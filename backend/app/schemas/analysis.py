from typing import Literal

from pydantic import BaseModel, Field


class AnalysisRequest(BaseModel):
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


class CriterionScoreResponse(BaseModel):
    score: int | None
    weight: int


class ScoreBreakdownResponse(BaseModel):
    technical_skills: CriterionScoreResponse
    experience_relevance: CriterionScoreResponse
    role_alignment: CriterionScoreResponse
    education_qualifications: CriterionScoreResponse
    location_eligibility: CriterionScoreResponse


class AnalysisResponse(BaseModel):
    matching_skills: list[str]
    missing_skills: list[str]
    vague_phrases: list[str]
    repeated_words: dict[str, int]
    bullet_issues: list[BulletIssueResponse]
    ats_readiness_score: int
    ats_issues: list[AtsIssueResponse]
    ats_passed_checks: list[str]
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
