from fastapi import APIRouter

from app.schemas.analysis import (
    AnalysisRequest,
    AnalysisResponse,
    CvReviewRequest,
    CvReviewResponse,
)
from app.services.application_analyser import analyse_application_text
from app.services.cv_review import review_cv_text

router = APIRouter(
    prefix="/analysis",
    tags=["analysis"],
)


@router.post("", response_model=AnalysisResponse)
def analyse_application(request: AnalysisRequest) -> AnalysisResponse:
    return analyse_application_text(
        cv_text=request.cv_text,
        job_description=request.job_description,
        repetition_rules=request.repetition_rules,
        experience_rules=request.experience_rules,
    )


@router.post("/review", response_model=CvReviewResponse)
def review_cv(request: CvReviewRequest) -> CvReviewResponse:
    return review_cv_text(request.cv_text, request.repetition_rules)
