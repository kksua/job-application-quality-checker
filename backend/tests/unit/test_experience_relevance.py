from datetime import date

import pytest
from app.schemas.experience import ExperienceRules
from app.services.scoring.experience_relevance import (
    analyse_experience_relevance,
    calculate_evidence_quality_score,
)
from pydantic import ValidationError

TODAY = date(2026, 12, 24)


def role(
    title="Frontend Developer Intern",
    dates="January 2024 – June 2024",
    bullet="Developed React user interfaces for a customer dashboard.",
):
    return f"EXPERIENCE\n{title} | Example Ltd | {dates}\n- {bullet}\n"


def assess(cv, job, **kwargs):
    return analyse_experience_relevance(cv, job, as_of=TODAY, **kwargs)


def test_generic_verb_overlap_does_not_match_unrelated_responsibilities():
    result = assess(
        role(bullet="Developed Python backend services for data ingestion."),
        "Develop React user interfaces.",
    )
    assert result.score == 0
    assert result.responsibilities[0].evidence == []


def test_specific_objects_and_role_local_technology_are_required():
    cv = role(
        bullet="Developed a React dashboard.\n- Developed REST APIs using Node.js."
    )
    result = assess(cv, "Develop REST APIs using React.")
    assert result.score == 0
    result = assess(cv, "Develop REST APIs using Node.js.")
    assert result.score == 100
    assert result.responsibilities[0].evidence[0].source == "professional"
    assert "Node.js" in result.responsibilities[0].evidence[0].text


def test_api_consumption_does_not_prove_api_implementation():
    assert (
        assess(
            role(bullet="Built React dashboards consuming external REST APIs."),
            "Develop REST APIs.",
        ).score
        == 0
    )
    assert (
        assess(
            role(bullet="Integrated external REST APIs into React dashboards."),
            "Integrate external REST APIs into React dashboards.",
        ).score
        == 100
    )


def test_specific_domain_nouns_are_not_replaced_by_generic_task_overlap():
    assert (
        assess(
            role(bullet="Developed weather reports using Power BI."),
            "Develop financial reports using Power BI.",
        ).score
        == 0
    )
    assert (
        assess(
            role(bullet="Developed financial reports using Power BI."),
            "Develop financial reports using Power BI.",
        ).score
        == 100
    )


def test_summary_and_global_skills_are_not_contextual_role_evidence():
    cv = "SUMMARY\nDeveloped React interfaces.\nSKILLS\nReact, TypeScript\n" + role(
        bullet="Developed Python backend services."
    )
    assert assess(cv, "Develop React interfaces.").score == 0


@pytest.mark.parametrize(
    "bullet",
    [
        "Did not develop React user interfaces.",
        "Observed colleagues develop React user interfaces.",
        "Will develop React user interfaces next year.",
        "Familiar with developing React user interfaces.",
    ],
)
def test_negated_observed_or_planned_work_is_not_completed_evidence(bullet):
    assert assess(role(bullet=bullet), "Develop React user interfaces.").score == 0


def test_conjunctions_keep_specific_objects_and_count_tasks_once():
    result = assess(
        role(
            bullet=(
                "Developed backend services using FastAPI.\n- Tested "
                "APIs and reduced defects by 30%."
            )
        ),
        (
            "Develop backend services, test APIs and monitor "
            "production systems. Develop backend services."
        ),
    )
    assert result.responsibility_score == 67
    assert len(result.responsibilities) == 3
    assert len(result.matched_signals) == 2


def test_shared_object_is_carried_across_coordinated_actions():
    result = assess(
        role(
            bullet=(
                "Developed backend services.\n- Tested backend "
                "services.\n- Deployed backend services."
            )
        ),
        "Develop, test and deploy backend services.",
    )
    assert result.score == 100
    assert len(result.responsibilities) == 3


def test_generic_duties_are_unknown_and_report_coverage():
    result = assess(role(), "You will develop, test and deploy.")
    assert result.score is None
    assert result.responsibility_coverage == 0
    assert result.unknowns


def test_no_responsibilities_or_minimum_is_unknown():
    assert (
        assess(role(), "We are looking for someone to join our growing team.").score
        is None
    )


def test_project_evidence_is_separate_from_professional_tenure():
    result = assess(
        (
            "PROJECTS\nReact Dashboard | January 2020 – December "
            "2025\n- Developed React user interfaces."
        ),
        "Develop React user interfaces. Minimum 2 years of React experience.",
    )
    assert result.responsibility_score == 100
    assert result.responsibilities[0].evidence[0].source == "project"
    assert result.relevant_months == 0
    assert result.duration_score == 0
    assert result.score == 75
    assert result.professional_roles == []
    assert result.duration_requirements[0].shortfall_months == 24


def test_default_and_configured_weights():
    job = "Develop React user interfaces. Minimum 2 years of React experience."
    result = assess(role(), job)
    assert result.responsibility_score == 100
    assert result.duration_score == 25
    assert result.score == 81
    assert (
        assess(
            role(),
            job,
            rules=ExperienceRules(responsibility_weight=0.5, duration_weight=0.5),
        ).score
        == 62
    )
    assert (
        assess(
            role(),
            "Develop React user interfaces.",
            rules=ExperienceRules(responsibility_weight=0.1, duration_weight=0.9),
        ).score
        == 100
    )


def test_unknown_dates_are_not_zero_duration_and_reduce_assessment_coverage():
    result = assess(
        role(dates="Dates unavailable"),
        "Develop React user interfaces. Minimum 2 years of React experience.",
    )
    assert result.duration_score is None
    assert result.duration_requirements[0].relevant_months is None
    assert result.duration_requirements[0].status == "unknown"
    assert result.score == 100
    assert result.assessment_coverage == 75
    assert result.shortfalls == []
    assert result.unknowns


def test_partial_unknown_tenure_reports_bounds_instead_of_confirmed_shortfall():
    cv = role() + role(title="React Developer", dates="unknown dates").replace(
        "EXPERIENCE\n", ""
    )
    result = assess(
        cv, "Develop React user interfaces. Minimum 2 years of React experience."
    )
    assert result.relevant_months == 6
    assert result.duration_requirements[0].status == "unknown"
    assert result.duration_requirements[0].months_not_demonstrated == 18
    assert result.duration_requirements[0].shortfall_months is None
    assert result.assessment_coverage == 87.5


def test_writing_quality_is_informational_and_does_not_change_match():
    plain = assess(
        role(bullet="Developed Python APIs for reporting."),
        "Develop Python APIs for reporting.",
    )
    quantified = assess(
        role(
            bullet=(
                "Developed Python APIs for reporting, reducing processing time by 25%."
            )
        ),
        "Develop Python APIs for reporting.",
    )
    assert plain.score == quantified.score == 100
    assert plain.evidence_quality_score != quantified.evidence_quality_score
    assert (
        calculate_evidence_quality_score(
            "- Reduced manual review time by 60%.\n- Automated a workflow for 20 users."
        )
        == 100
    )


@pytest.mark.parametrize(
    "values",
    [
        {"responsibility_weight": 0.6},
        {"responsibility_weight": -0.1, "duration_weight": 1.1},
        {"responsibility_weight": float("nan")},
        {"duration_weight": float("inf")},
        {"unexpected": True},
    ],
)
def test_invalid_scoring_configuration_is_rejected(values):
    with pytest.raises(ValidationError):
        ExperienceRules(**values)


def test_negated_technology_is_not_part_of_the_positive_task_evidence():
    assert (
        assess(
            role(bullet="Developed REST APIs without Python."),
            "Develop REST APIs using Python.",
        ).score
        == 0
    )


def test_coverage_includes_unsupported_responsibilities():
    result = assess(
        role(),
        (
            "Responsibilities:\n- Develop React interfaces.\n- "
            "Nurture strategic partner relationships."
        ),
    )
    assert result.responsibility_score == 100
    assert result.responsibility_coverage == 50
    assert not result.responsibilities[-1].assessable


def test_customer_audience_is_not_a_separate_implementation_responsibility():
    assert (
        assess(
            role(bullet="Built reusable React components."),
            "Develop React interfaces for customers.",
        ).score
        == 100
    )


def test_performed_tests_match_a_specific_testing_responsibility():
    result = assess(
        role(bullet="Performed API testing using pytest."),
        "Conduct API testing using pytest.",
    )
    assert result.score == 100
