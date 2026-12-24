import pytest
from app.services.bullet_analyser import (
    analyse_bullet,
    analyse_cv_bullets,
    contains_measurable_impact,
    extract_bullets,
    starts_with_action_verb,
)


def test_extract_bullets_returns_cv_bullets() -> None:
    text = """
Experience

- Built a FastAPI application.
• Reduced manual work by 60%.
* Worked on frontend tasks.
"""

    result = extract_bullets(text)

    assert result == [
        "Built a FastAPI application.",
        "Reduced manual work by 60%.",
        "Worked on frontend tasks.",
    ]


def test_starts_with_action_verb_returns_true() -> None:
    assert starts_with_action_verb("Developed a React dashboard for internal users.")


def test_starts_with_action_verb_returns_false() -> None:
    assert not starts_with_action_verb("Responsible for frontend development.")


def test_contains_measurable_impact_detects_percentage() -> None:
    assert contains_measurable_impact("Reduced review time by 60%.")


def test_contains_measurable_impact_returns_false_without_metric() -> None:
    assert not contains_measurable_impact(
        "Built a FastAPI service for document analysis."
    )


def test_analyse_bullet_detects_weak_bullet() -> None:
    result = analyse_bullet("Responsible for various tasks.")

    assert result["bullet"] == "Responsible for various tasks."
    assert "Bullet is too short" in result["issues"]
    assert "Bullet does not start with a strong action verb" in result["issues"]
    assert (
        "Consider adding an outcome or scope detail, if supported" in result["issues"]
    )


def test_analyse_bullet_accepts_strong_bullet() -> None:
    result = analyse_bullet("Reduced manual document review time by 60% using FastAPI.")

    assert result["issues"] == []


def test_analyse_cv_bullets_only_returns_problematic_bullets() -> None:
    cv_text = """
- Reduced manual review time by 60% using FastAPI.
- Worked on projects.
"""

    result = analyse_cv_bullets(cv_text)

    assert len(result) == 1
    assert result[0]["bullet"] == "Worked on projects."


@pytest.mark.parametrize(
    "prefix",
    ["", " • ", "\t-  ", "\u00a0▪\u00a0", "1. ", "2) ", "\n  —  ", "\ufeff\u200b• "],
)
@pytest.mark.parametrize(
    "sentence",
    [
        "Performed unit and functional testing across developed platform features.",
        (
            "Optimised PostgreSQL pagination, reducing response time "
            "from five seconds to one."
        ),
        (
            "Collaborated with clients to clarify requirements "
            "and prioritise improvements."
        ),
        "Combined open data with customer feedback for an interactive prototype.",
    ],
)
def test_requested_action_verbs_are_recognised_with_list_markers(
    prefix: str, sentence: str
) -> None:
    bullet = prefix + sentence
    assert starts_with_action_verb(bullet)
    result = analyse_bullet(bullet)
    assert "Bullet does not start with a strong action verb" not in result["issues"]
    assert result["bullet"] == bullet  # Preserve the source passage for highlighting.


@pytest.mark.parametrize(
    "verb",
    [
        "analysed",
        "analyzed",
        "modelled",
        "modeled",
        "organised",
        "organized",
        "prioritised",
        "prioritized",
        "standardised",
        "standardized",
        "summarised",
        "summarized",
        "customised",
        "customized",
        "reorganised",
        "reorganized",
        "conceptualised",
        "conceptualized",
        "optimised",
        "optimized",
        "PERFORMED",
        "cOlLaBoRaTeD",
    ],
)
def test_action_verbs_support_spelling_variants_and_case(verb: str) -> None:
    assert starts_with_action_verb(f"{verb} the customer support workflow.")


@pytest.mark.parametrize(
    "bullet",
    [
        "",
        "  •  ",
        "1. ",
        "\t- Responsible for frontend tasks.",
        "The team developed a dashboard.",
    ],
)
def test_normalising_list_markers_does_not_hide_weak_openings(bullet: str) -> None:
    assert not starts_with_action_verb(bullet)


def test_assisted_is_an_action_verb_but_vague_wording_is_still_reviewed() -> None:
    result = analyse_bullet(
        "• Assisted   with preparing documentation for the support team."
    )
    assert "Bullet does not start with a strong action verb" not in result["issues"]
    assert "Bullet contains vague wording: assisted with" in result["issues"]
