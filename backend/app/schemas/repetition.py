from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

ShortTerm = Annotated[str, Field(min_length=1, max_length=100)]


class RepetitionRules(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    enabled: bool = True
    entry_verb_minimum: int = Field(default=3, ge=2, le=50)
    cv_verb_minimum: int = Field(default=4, ge=2, le=100)
    phrase_minimum: int = Field(default=3, ge=2, le=50)
    duplicate_minimum: int = Field(default=2, ge=2, le=20)
    duplicate_min_words: int = Field(default=2, ge=2, le=20)
    stuffing_minimum: int = Field(default=3, ge=2, le=30)
    stuffing_min_share: float = Field(default=0.15, ge=0.05, le=1)
    additional_technical_terms: list[ShortTerm] = Field(
        default_factory=list, max_length=200
    )
    additional_common_words: list[ShortTerm] = Field(
        default_factory=list, max_length=200
    )
    additional_action_verbs: list[ShortTerm] = Field(
        default_factory=list, max_length=100
    )
    generic_phrases: list[ShortTerm] = Field(
        default_factory=lambda: [
            "responsible for",
            "worked on",
            "helped with",
            "assisted with",
        ],
        max_length=100,
    )


class RepetitionPassage(BaseModel):
    id: str
    text: str
    section: str
    entry: str | None = None
    line: int
    end_line: int


RepetitionKind = Literal[
    "keyword_stuffing", "action_verb", "generic_phrase", "duplicate_content"
]
RepetitionScope = Literal["passage", "experience_entry", "cv"]


class RepetitionWarning(BaseModel):
    id: str
    kind: RepetitionKind
    classification: Literal["optional_wording", "possible_duplication"]
    scope: RepetitionScope
    term: str
    count: int
    passages: list[RepetitionPassage]
    explanation: str
    suggestion: str
