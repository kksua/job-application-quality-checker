from app.services.ats_analyser import find_long_paragraphs
from app.services.bullet_analyser import extract_bullets
from app.services.text_units import segment_cv_text


def test_a_long_list_without_blank_lines_is_not_one_paragraph() -> None:
    bullets = [
        f"Developed feature {index} with accessible forms and automated tests."
        for index in range(15)
    ]
    text = "EXPERIENCE\nDeveloper | Example\n" + "\n".join("- " + p for p in bullets)
    assert extract_bullets(text) == bullets
    assert find_long_paragraphs(text) == []


def test_wrapped_and_numbered_bullets_remain_separate_units() -> None:
    text = (
        "PROJECTS\nTracker | 2026\n"
        "1. Built a reporting dashboard with accessible\n"
        "forms and 12 reusable components.\n"
        "2. Added 35 automated tests.\n"
        "•Fixed 9 layout issues."
    )
    assert extract_bullets(text) == [
        "Built a reporting dashboard with accessible forms and 12 reusable components.",
        "Added 35 automated tests.",
        "Fixed 9 layout issues.",
    ]
    assert find_long_paragraphs(text) == []


def test_length_is_calculated_per_actual_wrapped_paragraph() -> None:
    long = " ".join(["word"] * 81)
    short = " ".join(["word"] * 60)
    text = "SUMMARY\n" + " ".join(["word"] * 40) + "\n" + " ".join(["word"] * 41)
    assert find_long_paragraphs(text) == [long]
    assert find_long_paragraphs(short + "\n\n" + short) == []


def test_a_long_skills_list_is_not_a_prose_paragraph() -> None:
    assert find_long_paragraphs("SKILLS\n" + ", ".join(["Technology"] * 90)) == []


def test_headings_and_metadata_are_not_joined_to_body_paragraphs() -> None:
    units = segment_cv_text(
        "EXPERIENCE\nDeveloper | Example\n- Built APIs.\n"
        "EDUCATION\nUniversity\nSKILLS\nPython, React"
    )
    assert [unit.text for unit in units if unit.kind == "bullet"] == ["Built APIs."]
    assert find_long_paragraphs("\n".join(unit.text for unit in units)) == []


def test_skill_and_language_items_do_not_become_experience_bullet_advice() -> None:
    text = (
        "EXPERIENCE\n- Built 12 reusable components.\nSKILLS\n- React\n"
        "- Python\nLANGUAGES\n- English"
    )
    assert extract_bullets(text) == ["Built 12 reusable components."]
