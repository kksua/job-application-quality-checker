"""Configuration and auditable, backend-only experience assessment output."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ExperienceRules(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    responsibility_weight: float = Field(default=0.75, ge=0, le=1, allow_inf_nan=False)
    duration_weight: float = Field(default=0.25, ge=0, le=1, allow_inf_nan=False)
    lexical_overlap_threshold: float = Field(default=0.6, gt=0, le=1)
    partial_match_credit: float = Field(default=0.5, ge=0, lt=1)

    @model_validator(mode="after")
    def weights_sum_to_one(self) -> "ExperienceRules":
        if abs(self.responsibility_weight + self.duration_weight - 1) > 1e-6:
            raise ValueError("Experience weights must sum to 1.")
        return self


class ExperienceEvidence(BaseModel):
    text: str
    source: Literal["professional", "project", "unspecified"]
    entry_id: str
    entry: str


class ResponsibilityAssessment(BaseModel):
    id: str
    text: str
    action: str
    topics: list[str]
    skills: list[str]
    assessable: bool
    matched: bool = False
    match_level: Literal["matched", "partial", "unmatched", "unknown"] = "unmatched"
    match_score: float | None = None
    evidence: list[ExperienceEvidence] = Field(default_factory=list)
    reason: str | None = None


class ProfessionalRoleAssessment(BaseModel):
    id: str
    title: str
    date_text: str
    start_date: str | None = None
    end_date: str | None = None
    precision: Literal["day", "month", "year", "unknown"] = "unknown"
    relevant: bool = False
    months: int | None = None
    date_note: str | None = None


class DurationAssessment(BaseModel):
    text: str
    skills: list[str] = Field(default_factory=list)
    required_months: int
    relevant_months: int | None
    duration_score: float | None
    status: Literal["met", "shortfall", "unknown"]
    shortfall_months: int | None = None
    months_not_demonstrated: int
    assessment_coverage: float
    role_ids: list[str] = Field(default_factory=list)
    unknown_role_ids: list[str] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


class ExperienceRelevanceResult(BaseModel):
    assessed_as_of: str
    score: int | None
    responsibility_score: int | None
    duration_score: float | None = None
    relevant_months: int | None = None
    required_months: int | None = None
    assessment_coverage: float
    responsibility_coverage: float
    duration_coverage: float | None = None
    responsibilities: list[ResponsibilityAssessment] = Field(default_factory=list)
    duration_requirements: list[DurationAssessment] = Field(default_factory=list)
    professional_roles: list[ProfessionalRoleAssessment] = Field(default_factory=list)
    shortfalls: list[str] = Field(default_factory=list)
    unknowns: list[str] = Field(default_factory=list)
    rules: ExperienceRules
    # Retained for callers that inspect the former service result. These now
    # contain contextual task IDs, never generic action-verb overlap.
    job_signals: list[str] = Field(default_factory=list)
    cv_signals: list[str] = Field(default_factory=list)
    matched_signals: list[str] = Field(default_factory=list)
    evidence_quality_score: int | None = None
