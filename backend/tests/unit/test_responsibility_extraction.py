from pathlib import Path

import pytest
from app.schemas.experience import ExperienceRules
from app.services.scoring.experience_evidence import job_tasks
from app.services.scoring.experience_relevance import analyse_experience_relevance

FIXTURES = Path(__file__).parents[1] / "fixtures"


def assess(bullet, job, **kwargs):
    cv = (
        "EXPERIENCE\nSoftware Engineer | Company | January 2024 – June 2024\n- "
        + bullet
    )
    return analyse_experience_relevance(cv, job, **kwargs)


def test_user_jd_and_cv_regression_has_specific_credited_evidence_and_real_gaps():
    result = analyse_experience_relevance(
        (FIXTURES / "junior_fullstack_candidate.txt").read_text(),
        (FIXTURES / "junior_fullstack_jd.txt").read_text(),
    )
    assert len(result.responsibilities) == 12
    assert sum(item.match_level == "matched" for item in result.responsibilities) == 6
    assert sum(item.match_level == "partial" for item in result.responsibilities) == 1
    assert result.score == round((6 * 100 + 50) / 12) == 54
    assert result.duration_score is None
    assert result.responsibility_coverage == 100
    for action, topic in (
        ("work_with", "databases"),
        ("test", "tests"),
        ("debug", "defects"),
        ("optimize", "performance"),
    ):
        item = next(
            item
            for item in result.responsibilities
            if item.action == action and topic in item.topics
        )
        assert item.match_score == 100
        assert item.evidence
    for item in result.responsibilities:
        assert "Degree" not in item.text
        if (
            "fastapi" in item.skills
            or item.action in {"integrate", "review"}
            or "workflows" in item.topics
        ):
            assert item.match_score == 0
            assert item.evidence == []
    partial = next(
        item for item in result.responsibilities if item.match_level == "partial"
    )
    assert partial.action == "collaborate"
    assert "Collaborated with clients" in partial.evidence[0].text
    assert "collaborator groups" in partial.reason


def test_requirements_degrees_and_soft_skills_do_not_become_responsibilities():
    job = """Responsibilities:
- Develop React interfaces.
Requirements:
- Degree in Software Engineering, Computer Science or a related field.
- Experience developing Python APIs.
- Good communication skills in English.
- early in career
"""
    tasks = job_tasks(job)
    assert len(tasks) == 1
    assert tasks[0].skills == frozenset({"react"})
    assert (
        analyse_experience_relevance(
            "Developed React interfaces.",
            "Degree in Software Engineering, Computer Science or a related field.",
        ).score
        is None
    )


def test_intro_duplicates_are_suppressed_but_unique_duties_remain():
    job = """You will develop frontend and backend systems,
integrate APIs and improve application performance.
You will work closely with engineers and product team members.
Responsibilities:
- Develop React interfaces.
- Build Python backend APIs.
- Integrate REST APIs.
- Improve application performance.
"""
    tasks = job_tasks(job)
    assert len(tasks) == 5
    assert sum(item.action == "integrate" for item in tasks) == 1
    assert sum(item.action == "optimize" for item in tasks) == 1
    assert sum(item.action == "collaborate" for item in tasks) == 1


def test_participation_list_is_split_into_distinct_duties():
    result = assess(
        "Resolved software defects and improved application performance.",
        (
            "Participate in debugging, code reviews and "
            "application performance improvements."
        ),
    )
    assert [item.action for item in result.responsibilities] == [
        "debug",
        "review",
        "optimize",
    ]
    assert [item.match_score for item in result.responsibilities] == [100, 0, 100]
    assert result.responsibility_score == 67


def test_supporting_workflows_does_not_create_spurious_build_and_deploy_tasks():
    tasks = job_tasks(
        "Support deployment and development workflows using Git and Docker."
    )
    assert len(tasks) == 1
    assert tasks[0].action == "maintain"
    assert tasks[0].skills == frozenset({"git", "docker"})


def test_compound_testing_and_typed_code_are_matched_without_claiming_code_quality():
    result = assess(
        "Performed unit and functional testing and resolved software defects.",
        "Write clean, maintainable and tested code.",
    )
    assert [item.action for item in result.responsibilities] == ["build", "test"]
    assert result.responsibilities[1].match_score == 100
    assert result.responsibilities[0].match_score == 0
    assert "do not verify code quality" in result.responsibilities[0].reason


@pytest.mark.parametrize("verb", ["Optimised", "Optimized", "Optimising", "Optimizing"])
def test_database_optimisation_is_specific_database_work(verb):
    result = assess(
        f"{verb} PostgreSQL pagination to reduce transferred data.",
        "Work with PostgreSQL databases.",
    )
    assert result.responsibility_score == 100


def test_different_collaborators_get_explicit_partial_credit():
    cv = (
        "Collaborated with clients to clarify requirements and prioritise improvements."
    )
    job = "Work closely with engineers and product team members."
    partial = assess(cv, job)
    assert partial.responsibility_score == 50
    assert partial.responsibilities[0].match_level == "partial"
    assert not partial.responsibilities[0].matched
    assert assess(cv, job, rules=ExperienceRules(partial_match_credit=0.25)).score == 25
    assert (
        assess("Collaborated with engineers and product team members.", job).score
        == 100
    )
    assert assess("Developed React interfaces.", job).score == 0


def test_building_an_api_consumer_is_not_backend_api_implementation():
    result = assess(
        "Built a React dashboard using REST APIs and Python.",
        "Build REST APIs using Python.",
    )
    assert result.responsibility_score == 0


def test_manual_article_review_is_not_code_review():
    assert (
        assess(
            "Reviewed article summaries to reduce manual review time.",
            "Participate in code reviews.",
        ).score
        == 0
    )
    assert (
        assess(
            "Reviewed pull requests and software code changes.",
            "Participate in code reviews.",
        ).score
        == 100
    )


def test_distinct_domain_responsibilities_are_not_deduplicated():
    result = assess(
        "Built financial reports using Power BI.",
        (
            "Develop financial reports using Power BI. Develop "
            "weather reports using Power BI."
        ),
    )
    assert len(result.responsibilities) == 2
    assert result.score == 50


def test_negated_participation_does_not_prove_the_embedded_activities():
    assert (
        assess(
            "Did not participate in debugging or code reviews.",
            "Participate in debugging and code reviews.",
        ).score
        == 0
    )


def test_wrapped_jd_paragraphs_and_bullets_preserve_the_same_tasks():
    job = (
        "You will work closely with engineers and product team members.\n\n"
        "Responsibilities:\n- Develop React interfaces using TypeScript.\n"
        "- Work with PostgreSQL databases."
    )
    wrapped = job.replace("with engineers", "with\nengineers").replace(
        "using TypeScript", "using\nTypeScript"
    )

    def tasks(text):
        return [
            (item.action, item.skills, item.topics, item.audiences)
            for item in job_tasks(text)
        ]

    assert tasks(job) == tasks(wrapped)
