import re

VAGUE_PHRASES = {
    "hard working",
    "hard-working",
    "team player",
    "results driven",
    "detail oriented",
    "good communication skills",
    "excellent communication skills",
    "responsible for",
    "worked on",
    "helped with",
    "various tasks",
    "multiple projects",
}

STOP_WORDS = {
    "about",
    "after",
    "also",
    "been",
    "being",
    "from",
    "have",
    "into",
    "more",
    "that",
    "their",
    "them",
    "then",
    "there",
    "these",
    "they",
    "this",
    "using",
    "very",
    "were",
    "with",
    "worked",
    "experience",
}


def normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", text.lower()).strip()


def find_vague_phrases(text: str) -> list[str]:
    normalized_text = normalize_text(text)

    return sorted(phrase for phrase in VAGUE_PHRASES if phrase in normalized_text)


def extract_words(text: str) -> list[str]:
    return re.findall(r"\b[a-zA-Z]{4,}\b", text.lower())


def find_repeated_words(
    text: str,
    minimum_count: int = 3,
) -> dict[str, int]:
    """Compatibility helper; counts only context-aware wording warnings."""
    from app.schemas.repetition import RepetitionRules
    from app.services.repetition_analyser import analyse_repetition

    rules = RepetitionRules(
        entry_verb_minimum=minimum_count,
        cv_verb_minimum=max(4, minimum_count),
        phrase_minimum=minimum_count,
        stuffing_minimum=minimum_count,
    )
    return {
        warning.term: warning.count
        for warning in analyse_repetition(text, rules)
        if warning.classification == "optional_wording"
    }
