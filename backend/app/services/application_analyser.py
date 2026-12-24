from app.schemas.analysis import (
    AnalysisResponse,
    CriterionScoreResponse,
    ScoreBreakdownResponse,
)
from app.schemas.experience import ExperienceRules
from app.schemas.repetition import RepetitionRules
from app.services.cv_review import review_cv_text
from app.services.scoring.application_score import (
    EDUCATION_QUALIFICATIONS_WEIGHT,
    EXPERIENCE_RELEVANCE_WEIGHT,
    LOCATION_ELIGIBILITY_WEIGHT,
    ROLE_ALIGNMENT_WEIGHT,
    TECHNICAL_SKILLS_WEIGHT,
    calculate_application_score,
)
from app.services.scoring.experience_relevance import (
    analyse_experience_relevance,
)
from app.services.scoring.location_eligibility import (
    analyse_location_eligibility,
)
from app.services.scoring.qualification_match import (
    analyse_qualification_match,
)
from app.services.scoring.role_alignment import analyse_role_alignment
from app.services.skill_matcher import analyse_skill_match


def analyse_application_text(
    cv_text: str,
    job_description: str,
    repetition_rules: RepetitionRules | None = None,
    experience_rules: ExperienceRules | None = None,
) -> AnalysisResponse:
    matching_skills, missing_skills, technical_skills_score = analyse_skill_match(
        cv_text=cv_text,
        job_description=job_description,
    )

    role_alignment = analyse_role_alignment(
        cv_text=cv_text,
        job_description=job_description,
    )

    experience_relevance = analyse_experience_relevance(
        cv_text=cv_text,
        job_description=job_description,
        rules=experience_rules,
    )

    qualification_match = analyse_qualification_match(
        cv_text=cv_text,
        job_description=job_description,
    )
    location_eligibility = analyse_location_eligibility(
        cv_text=cv_text,
        job_description=job_description,
    )
    application_score = calculate_application_score(
        technical_skills_score=technical_skills_score,
        experience_relevance_score=experience_relevance.score,
        role_alignment_score=role_alignment.score,
        education_qualifications_score=qualification_match.score,
        location_eligibility_score=location_eligibility.score,
    )

    writing_review = review_cv_text(cv_text, repetition_rules)

    score_breakdown = ScoreBreakdownResponse(
        technical_skills=CriterionScoreResponse(
            score=technical_skills_score,
            weight=TECHNICAL_SKILLS_WEIGHT,
        ),
        experience_relevance=CriterionScoreResponse(
            score=experience_relevance.score,
            weight=EXPERIENCE_RELEVANCE_WEIGHT,
        ),
        role_alignment=CriterionScoreResponse(
            score=role_alignment.score,
            weight=ROLE_ALIGNMENT_WEIGHT,
        ),
        education_qualifications=CriterionScoreResponse(
            score=qualification_match.score,
            weight=EDUCATION_QUALIFICATIONS_WEIGHT,
        ),
        location_eligibility=CriterionScoreResponse(
            score=location_eligibility.score,
            weight=LOCATION_ELIGIBILITY_WEIGHT,
        ),
    )

    return AnalysisResponse(
        location_assessment=location_eligibility,
        experience_assessment=experience_relevance,
        matching_skills=matching_skills,
        missing_skills=missing_skills,
        **writing_review.model_dump(),
        match_score=application_score.match_score,
        score_breakdown=score_breakdown,
    )
