from datetime import date

import pytest
from app.services.scoring.experience_duration import (
    minimum_requirements,
    parse_interval,
)
from app.services.scoring.experience_relevance import analyse_experience_relevance

TODAY = date(2026, 12, 24)


def assess(
    entries, job="Develop React interfaces. Minimum 2 years of React experience."
):
    return analyse_experience_relevance("EXPERIENCE\n" + entries, job, as_of=TODAY)


def entry(title, dates, skill="React"):
    return f"{title} | Company | {dates}\n- Developed {skill} interfaces.\n"


def test_internships_and_alternance_are_counted_and_overlap_is_merged():
    result = assess(
        entry("Frontend Developer Intern", "January 2024 – June 2024")
        + entry("Frontend Developer Alternance", "April 2024 – December 2024")
    )
    assert result.relevant_months == 12
    assert result.duration_score == 50
    assert result.score == 88
    assert result.duration_requirements[0].shortfall_months == 12
    assert len(result.professional_roles) == 2


def test_overlapping_identical_roles_are_not_double_counted():
    result = assess(
        entry("Frontend Developer Intern", "January 2024 – December 2024") * 2
    )
    assert result.relevant_months == 12


def test_distinct_and_adjacent_periods_are_merged_or_summed():
    result = assess(
        entry("Frontend Developer Intern", "January 2024 – June 2024")
        + entry("Frontend Developer", "July 2024 – December 2024")
        + entry("Frontend Developer", "January 2025 – June 2025")
    )
    assert result.relevant_months == 18
    assert result.duration_score == 75


def test_only_relevant_professional_roles_count():
    result = assess(
        entry("Frontend Developer Intern", "January 2024 – June 2024")
        + (
            "Marketing Manager | Other | January 2020 – December "
            "2023\n- Managed advertising campaigns and social "
            "media.\n"
        )
    )
    assert result.relevant_months == 6
    assert not result.professional_roles[1].relevant


def test_each_skill_minimum_uses_its_own_role_local_evidence():
    result = assess(
        entry("Python Developer", "January 2022 – December 2023", "Python")
        + entry("React Developer Intern", "January 2024 – June 2024"),
        (
            "Develop React interfaces. Minimum 2 years of Python "
            "experience and 1 year of React experience."
        ),
    )
    items = {item.skills[0]: item for item in result.duration_requirements}
    assert items["python"].relevant_months == 24
    assert items["python"].status == "met"
    assert items["react"].relevant_months == 6
    assert items["react"].shortfall_months == 6
    assert result.duration_score == 50


def test_global_skills_do_not_grant_tenure_to_an_unrelated_role():
    result = analyse_experience_relevance(
        "SKILLS\nPython\nEXPERIENCE\n"
        + entry("React Developer", "January 2022 – December 2024"),
        "Minimum 2 years of Python experience.",
        as_of=TODAY,
    )
    assert result.duration_score == 0
    assert result.duration_requirements[0].relevant_months == 0


@pytest.mark.parametrize(
    "text,months",
    [
        ("Minimum 2–4 years of Python experience.", 24),
        ("At least 3 to 5 years of Python experience.", 36),
        ("3+ years of Python experience.", 36),
        ("18 months of Python experience.", 18),
        ("At least two years of Python experience.", 24),
        ("2.5 years of Python experience.", 30),
    ],
)
def test_minimum_year_ranges_use_the_lower_bound(text, months):
    result = minimum_requirements(text)
    assert len(result) == 1
    assert result[0].required_months == months
    assert result[0].skills == frozenset({"python"})


@pytest.mark.parametrize(
    "text",
    [
        "Up to 3 years of Python experience.",
        "A maximum 3 years of Python experience.",
        "3 years of Python experience preferred.",
        "Ideally 3 years of Python experience.",
        "The programme starts in 2026.",
        "A four-year degree in computer science.",
    ],
)
def test_preferences_maximums_and_dates_are_not_minimum_experience(text):
    assert minimum_requirements(text) == []


@pytest.mark.parametrize(
    "text,months",
    [
        ("January 2024 – June 2024", 6),
        ("March–June 2024", 4),
        ("2024-01 – 2024-06", 6),
        ("01/2024 – 06/2024", 6),
        ("2024-01-01 – 2024-07-01", 6),
        ("January 2026 – Present", 11),
        ("2022 – 2024", 12),
    ],
)
def test_supported_dates_and_conservative_year_only_bounds(text, months):
    result = assess(entry("React Developer", text))
    assert result.relevant_months == months


@pytest.mark.parametrize(
    "text",
    [
        "2024",
        "2024 –",
        "June 2024 – March 2024",
        "2025 – 2022",
        "January 2028 – June 2028",
        "Spring 2024 – Autumn 2024",
        "2024-13 – 2025-02",
    ],
)
def test_unclear_reversed_or_future_dates_are_unknown(text):
    interval, note = parse_interval(text, TODAY)
    assert interval is None
    assert note


def test_and_skill_requirements_are_independent_while_or_allows_alternatives():
    both = minimum_requirements("Minimum 2 years of Python and React experience.")
    either = minimum_requirements("Minimum 2 years of Python or React experience.")
    assert {item.skills for item in both} == {
        frozenset({"python"}),
        frozenset({"react"}),
    }
    assert either[0].skills == frozenset({"python", "react"})


def test_overall_and_skill_specific_requirements_do_not_borrow_months():
    result = assess(
        entry("Python Developer", "January 2022 – December 2023", "Python")
        + entry("React Developer", "January 2024 – June 2024"),
        (
            "Minimum 3 years of professional experience, "
            "including 1 year of React experience."
        ),
    )
    items = result.duration_requirements
    assert items[0].skills == []
    assert items[0].relevant_months == 30
    assert items[1].skills == ["react"]
    assert items[1].relevant_months == 6


def test_negated_technology_does_not_establish_skill_tenure():
    cv = entry("Frontend Developer", "January 2022 – December 2023")
    cv += "- No experience with Python.\n"
    result = assess(cv, "Minimum 2 years of Python experience.")
    assert result.duration_score == 0


def test_explicit_skill_subperiod_is_used_instead_of_entire_role():
    cv = "Python Developer | Employer | January 2022 – December 2024\n"
    cv += "- Used Python from January 2024 to June 2024 to build reporting APIs.\n"
    result = assess(cv, "Minimum 2 years of Python experience.")
    assert result.relevant_months == 6
    assert result.duration_requirements[0].shortfall_months == 18


def test_undated_skill_subperiod_is_unknown_instead_of_full_role_credit():
    cv = "Software Engineer | Employer | January 2022 – December 2024\n"
    cv += "- Used Python for the last 6 months to build reporting APIs.\n"
    result = assess(cv, "Minimum 2 years of Python experience.")
    assert result.duration_score is None
    assert result.duration_requirements[0].status == "unknown"


def test_personal_project_inside_experience_section_does_not_grant_tenure():
    cv = entry("Personal Project - React Dashboard", "January 2022 – December 2024")
    assert assess(cv).relevant_months == 0


def test_skill_name_before_the_duration_is_scoped_correctly():
    assert minimum_requirements("Python experience for 2–3 years.")[
        0
    ].skills == frozenset({"python"})


def test_exact_last_day_of_month_is_included():
    assert (
        assess(entry("React Developer", "2024-01-01 – 2024-06-30")).relevant_months == 6
    )


def test_a_scoped_backend_minimum_does_not_count_an_unrelated_frontend_role():
    result = assess(
        entry("React Developer", "January 2022 – December 2024"),
        "Develop React interfaces. Minimum 2 years of backend experience.",
    )
    assert result.duration_score == 0


def test_intern_title_and_work_context_support_a_duration_only_frontend_jd():
    result = assess(
        entry("Frontend Intern", "January 2024 – June 2024"),
        "Frontend Developer. Minimum 1 year of professional experience.",
    )
    assert result.relevant_months == 6
    assert result.duration_score == 50


@pytest.mark.parametrize(
    "text",
    [
        "Minimum between 2 and 4 years of Python experience.",
        "Minimum two to four years of Python experience.",
    ],
)
def test_additional_range_forms_use_the_lower_bound(text):
    assert minimum_requirements(text)[0].required_months == 24


def test_duration_retains_precision_until_the_final_score():
    result = assess(
        entry("React Developer", "January 2024 – February 2024"),
        "Minimum 3 years of React experience.",
    )
    assert result.duration_score == pytest.approx(2 / 36 * 100)


def test_a_started_contract_with_a_future_end_counts_elapsed_time_only():
    result = assess(entry("React Developer Alternance", "January 2026 – June 2027"))
    assert result.relevant_months == 11
    assert "Future end date clipped" in result.professional_roles[0].date_note


def test_a_skill_in_an_unrelated_domain_does_not_meet_a_scoped_minimum():
    cv = "Data Analyst | Company | January 2022 – December 2024\n"
    cv += "- Analysed statistical datasets using Python.\n"
    result = assess(cv, "Minimum 2 years of Python backend experience.")
    assert result.duration_score == 0
