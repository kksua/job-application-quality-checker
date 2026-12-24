import pytest
from app.services.bullet_analyser import analyse_bullet, contains_measurable_impact
from app.services.quantification import classify_quantification, quantified_evidence


@pytest.mark.parametrize(
    "text,kind",
    [
        ("Reduced review time from 8 minutes to 3 minutes.", "outcome"),
        ("Reduced latency from 1.8 seconds to 0.6 seconds.", "outcome"),
        ("Refactored interfaces, reducing duplicate code by 25%.", "outcome"),
        ("Increased coverage from 45% to 82%.", "outcome"),
        ("Supported 150 customers on the billing platform.", "scope"),
        ("Built 12 components for the booking dashboard.", "scope"),
        ("Added 35 tests for the reporting application.", "scope"),
        ("Resolved 18 defects in the reporting application.", "outcome"),
        (
            "Responsible for frontend maintenance, resolving 18 reported defects "
            "over six months.",
            "outcome",
        ),
        ("18 reported defects resolved over six months.", "outcome"),
        ("18 reported defects were resolved over six months.", "outcome"),
        ("Fixed 9 layout issues on the website.", "outcome"),
        ("Automated 4 workflows for the support team.", "scope"),
        ("Designed 6 screens for the booking workflow.", "scope"),
        ("Reduced questions from 10 to 4 per month.", "outcome"),
        ("Supported 1,500 customers through a booking platform.", "scope"),
        ("Built 12 reusable React components for the dashboard.", "scope"),
        ("Supported 150 active enterprise customers on the platform.", "scope"),
        ("Added 35 automated regression test cases.", "scope"),
        ("Saved £1,200 on monthly operating costs.", "outcome"),
    ],
)
def test_recognises_quantified_outcomes_and_scope(text: str, kind: str) -> None:
    assert classify_quantification(text) == kind
    issues = analyse_bullet(text)["issues"]
    assert not any(
        "scope detail" in issue or "measurable impact" in issue for issue in issues
    )


@pytest.mark.parametrize(
    "text",
    [
        "Developed the application in 2025.",
        "Worked on projects from 2025 to 2026.",
        "Internship June 2025 – October 2025.",
        "Delivered the project on 2025-06-01.",
        "Joined the company in 06/2025.",
        "Built an application with Python 3.11.",
    ],
)
def test_dates_and_versions_alone_are_not_measurable_results(text: str) -> None:
    assert classify_quantification(text) == "none"
    assert not contains_measurable_impact(text)


def test_scope_is_not_mislabeled_as_measurable_impact() -> None:
    assert not contains_measurable_impact("Developed 12 components for the dashboard.")
    assert contains_measurable_impact("Reduced duplicate code by 25%.")


def test_contextual_rate_keeps_its_unit_and_before_after_values() -> None:
    assert quantified_evidence("Reduced questions from 10 to 4 per month.") == [
        {"text": "from 10 to 4 per month", "kind": "outcome"},
    ]


def test_mixed_scope_and_outcome_keep_their_distinction() -> None:
    evidence = quantified_evidence(
        "Built 12 components and reduced code duplication by 25%."
    )
    assert evidence == [
        {"text": "12 components", "kind": "scope"},
        {"text": "25%", "kind": "outcome"},
    ]


def test_valid_scope_and_coverage_examples_do_not_get_generic_bullet_warnings() -> None:
    assert (
        analyse_bullet("Supported 150 customers on the billing platform.")["issues"]
        == []
    )
    assert analyse_bullet("Increased test coverage from 45% to 82%.")["issues"] == []


def test_planned_resolution_is_not_treated_as_a_completed_outcome() -> None:
    assert (
        classify_quantification("18 reported defects to be resolved next month.")
        == "scope"
    )
    assert (
        classify_quantification("18 reported defects requiring resolution.") == "scope"
    )
