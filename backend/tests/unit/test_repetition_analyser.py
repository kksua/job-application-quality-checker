import pytest
from app.schemas.repetition import RepetitionRules
from app.services.repetition_analyser import analyse_repetition
from pydantic import ValidationError


def test_technical_terms_in_distinct_sections_are_not_overused() -> None:
    text = """Frontend Developer
SUMMARY
Frontend developer experienced in React, Python and Docker.
SKILLS
React, Python, Docker, Power BI
EXPERIENCE
Frontend Developer | Example Company
- Built a dashboard using React and Python.
PROJECTS
Tracker | 2026
- Developed a React application packaged with Docker.
CERTIFICATIONS
AWS Certified Cloud Practitioner
"""
    assert analyse_repetition(text) == []


def test_common_words_have_no_standalone_frequency_warning() -> None:
    assert analyse_repetition("and with development " * 20) == []


@pytest.mark.parametrize("term", ["React", "Power BI", "Frontend Developer"])
def test_dense_repetition_within_a_passage_is_keyword_stuffing(term: str) -> None:
    warnings = analyse_repetition(
        f"SUMMARY\nUsed {term} to build {term} interfaces and {term} components "
        f"for a {term} app."
    )
    assert len(warnings) == 1
    warning = warnings[0]
    assert warning.kind == "keyword_stuffing"
    assert warning.term == term.lower()
    assert warning.count == 4
    assert len(warning.passages) == 1
    assert warning.classification == "optional_wording"
    assert "customer-facing" not in warning.suggestion


def test_three_bullet_openings_in_one_entry_offer_optional_variety() -> None:
    warnings = analyse_repetition("""EXPERIENCE
Developer | Example Company
- Developed a customer dashboard.
- Developed REST APIs.
- Developed automated tests.
""")
    assert len(warnings) == 1
    warning = warnings[0]
    assert (warning.kind, warning.term, warning.count) == (
        "action_verb",
        "developed",
        3,
    )
    assert warning.scope == "experience_entry"
    assert len(warning.passages) == 3
    assert all(p.entry == "Developer | Example Company" for p in warning.passages)
    assert "only where accurate" in warning.suggestion


def test_two_roles_with_fewer_than_four_total_openings_do_not_trigger() -> None:
    assert (
        analyse_repetition("""EXPERIENCE
Developer | First Company
- Developed a dashboard.
- Developed an API.
Developer | Second Company
- Developed regression tests.
""")
        == []
    )


def test_four_openings_across_cv_are_one_warning_not_entry_duplicates() -> None:
    warnings = analyse_repetition("""EXPERIENCE
Developer | First Company
- Built a dashboard.
- Built a payments service.
PROJECTS
Independent tracker
- Built integration tests.
- Built an analytics pipeline.
""")
    assert len(warnings) == 1
    assert warnings[0].scope == "cv"
    assert warnings[0].count == 4
    assert {p.section for p in warnings[0].passages} == {"experience", "projects"}


def test_generic_phrases_ask_for_contribution_without_inventing_ownership() -> None:
    text = """EXPERIENCE
Developer | Example Company
- Responsible for frontend development.
- Responsible for testing.
- Responsible for database maintenance.
"""
    (warning,) = analyse_repetition(text)
    assert warning.kind == "generic_phrase"
    assert warning.count == 3
    assert "personally do" in warning.suggestion
    assert "Do not assume" in warning.suggestion
    assert "Built frontend" not in warning.suggestion
    assert analyse_repetition(text.rsplit("- Responsible", 1)[0]) == []


def test_identical_bullets_under_different_roles_show_both_locations() -> None:
    text = """EXPERIENCE
Frontend Developer | First Company
- Built responsive interfaces using React and TypeScript.
Frontend Developer | Second Company
- Built responsive interfaces using React and TypeScript.
"""
    (warning,) = analyse_repetition(text)
    assert warning.kind == "duplicate_content"
    assert warning.classification == "possible_duplication"
    assert warning.count == 2
    assert len({p.id for p in warning.passages}) == 2
    assert warning.passages[0].entry != warning.passages[1].entry
    assert "Nothing is deleted automatically" in warning.suggestion


def test_duplicate_content_is_not_reported_again_as_phrase_or_verb_repetition() -> None:
    text = "EXPERIENCE\nDeveloper | Example\n" + (
        "- Responsible for frontend development.\n" * 3
    )
    warnings = analyse_repetition(text)
    assert [w.kind for w in warnings] == ["duplicate_content"]


def test_duplicated_sentence_inside_different_bullets_is_detected() -> None:
    warnings = analyse_repetition("""EXPERIENCE
Developer | Example
- Built responsive interfaces. Also tested a booking feature.
- Built responsive interfaces. Later maintained a reporting tool.
""")
    assert len(warnings) == 1
    assert warnings[0].term == "Built responsive interfaces."
    assert all(p.text == warnings[0].term for p in warnings[0].passages)


def test_rules_and_custom_terms_are_configurable_and_validated() -> None:
    text = "SUMMARY\nUsed WidgetPro for WidgetPro dashboards and WidgetPro charts."
    assert analyse_repetition(text) == []
    rules = RepetitionRules(additional_technical_terms=["WidgetPro"])
    assert analyse_repetition(text, rules)[0].kind == "keyword_stuffing"
    assert analyse_repetition(text, RepetitionRules(enabled=False)) == []
    with pytest.raises(ValidationError):
        RepetitionRules(entry_verb_minimum=0)
    with pytest.raises(ValidationError):
        RepetitionRules(stuffing_min_share=2)


def test_wrapped_bullets_keep_source_lines_and_entry_context() -> None:
    warnings = analyse_repetition("""EXPERIENCE
Developer | Example Company
- Developed a customer dashboard with accessible
  interfaces and a booking form.
- Developed REST APIs.
- Developed automated tests.
""")
    (warning,) = warnings
    assert warning.count == 3
    assert warning.passages[0].line == 3
    assert warning.passages[0].end_line == 4


def test_local_and_global_thresholds_can_be_changed_independently() -> None:
    text = "EXPERIENCE\nDeveloper | Example\n- Built dashboards.\n- Built APIs."
    assert analyse_repetition(text) == []
    rules = RepetitionRules(entry_verb_minimum=2, cv_verb_minimum=8)
    assert analyse_repetition(text, rules)[0].scope == "experience_entry"


def test_distinct_duplicated_sentences_are_not_hidden_by_overlapping_bullets() -> None:
    warnings = analyse_repetition("""EXPERIENCE
Developer | Example
- Built responsive interfaces. Wrote regression tests.
- Built responsive interfaces. Maintained a reporting service.
- Designed database tables. Wrote regression tests.
""")
    assert {warning.term for warning in warnings} == {
        "Built responsive interfaces.",
        "Wrote regression tests.",
    }
    assert all(warning.count == 2 for warning in warnings)


def test_wrapped_summary_is_checked_as_one_sentence() -> None:
    (warning,) = analyse_repetition(
        "SUMMARY\nUsed React to build React interfaces and\n"
        "React components for a React app."
    )
    assert warning.kind == "keyword_stuffing"
    assert warning.count == 4
    assert warning.passages[0].line == 2
    assert warning.passages[0].end_line == 3


def test_compact_pdf_bullet_markers_preserve_entry_verb_counts() -> None:
    (warning,) = analyse_repetition(
        "EXPERIENCE\nDeveloper | Example\n•Developed dashboards.\n"
        "•Developed APIs.\n•Developed tests."
    )
    assert warning.kind == "action_verb"
    assert warning.count == 3
