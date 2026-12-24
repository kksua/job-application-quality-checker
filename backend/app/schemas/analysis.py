from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.experience import ExperienceRelevanceResult, ExperienceRules
from app.schemas.location import LocationEligibilityResult
from app.schemas.repetition import RepetitionRules, RepetitionWarning


class AnalysisRequest(BaseModel):
    experience_rules: ExperienceRules | None = None
    repetition_rules: RepetitionRules | None = None
    cv_text: str = Field(
        min_length=20,
        max_length=30000,
        description="The candidate's CV content.",
    )
    job_description: str = Field(
        min_length=20,
        max_length=30000,
        description="The target job description.",
    )


class BulletIssueResponse(BaseModel):
    bullet: str
    issues: list[str]


class AtsIssueResponse(BaseModel):
    category: str
    severity: Literal["low", "medium", "high"]
    message: str
    passages: list[str] = Field(default_factory=list)


class QuantifiedEvidenceResponse(BaseModel):
    text: str
    kind: Literal["outcome", "scope"]


class BulletEvidenceResponse(BaseModel):
    bullet: str
    quantification: Literal["outcome", "scope", "none"]
    evidence: list[QuantifiedEvidenceResponse]


class CriterionScoreResponse(BaseModel):
    score: int | None
    weight: int


class ScoreBreakdownResponse(BaseModel):
    technical_skills: CriterionScoreResponse
    experience_relevance: CriterionScoreResponse
    role_alignment: CriterionScoreResponse
    education_qualifications: CriterionScoreResponse
    location_eligibility: CriterionScoreResponse


class CvReviewRequest(BaseModel):
    cv_text: str = Field(min_length=20, max_length=30000)
    repetition_rules: RepetitionRules | None = None


class CvReviewResponse(BaseModel):
    vague_phrases: list[str]
    repeated_words: dict[str, int]
    repetition_warnings: list[RepetitionWarning] = Field(default_factory=list)
    bullet_issues: list[BulletIssueResponse]
    bullet_evidence: list[BulletEvidenceResponse] = Field(default_factory=list)
    ats_readiness_score: int
    ats_issues: list[AtsIssueResponse]
    contact_issues: list[AtsIssueResponse] = Field(default_factory=list)
    ats_passed_checks: list[str]


class AnalysisResponse(CvReviewResponse):
    location_assessment: LocationEligibilityResult | None = None
    experience_assessment: ExperienceRelevanceResult | None = None
    matching_skills: list[str]
    missing_skills: list[str]
    match_score: int
    score_breakdown: ScoreBreakdownResponse


class TailoringRequest(BaseModel):
    cv_text: str = Field(
        min_length=20,
        max_length=30000,
        description="The candidate's CV content.",
    )
    job_description: str = Field(
        min_length=20,
        max_length=30000,
        description="The target job description.",
    )


class TailoringResponse(BaseModel):
    headline: str
    summary: str


class BulletRewriteRequest(BaseModel):
    action: Literal["bullet", "improve", "tailor", "shorten"] = "bullet"
    bullet: str = Field(
        min_length=3,
        max_length=3000,
        description="The original CV bullet to rewrite.",
    )
    cv_context: str = Field(
        min_length=20,
        max_length=30000,
        description="Relevant candidate CV context for fact preservation.",
    )
    job_description: str = Field(
        min_length=20,
        max_length=30000,
        description="The target job description.",
    )


class BulletRewriteResponse(BaseModel):
    rewritten_bullet: str


class CvConversationMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(
        min_length=1,
        max_length=2000,
        description="A message in the CV editing conversation.",
    )


class CvConversationRequest(BaseModel):
    structured_cv: dict[str, object]
    job_description: str = Field(
        min_length=20,
        max_length=30000,
        description="The target job description.",
    )
    messages: list[CvConversationMessage] = Field(min_length=1, max_length=8)


class CvConversationResponse(BaseModel):
    reply: str
    structured_cv: dict[str, object]
