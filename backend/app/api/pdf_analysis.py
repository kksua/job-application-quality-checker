from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from pydantic import ValidationError

from app.schemas.analysis import AnalysisResponse
from app.schemas.experience import ExperienceRules
from app.schemas.repetition import RepetitionRules
from app.services.application_analyser import analyse_application_text
from app.services.pdf_extractor import (
    PdfExtractionError,
    extract_text_from_pdf,
)

router = APIRouter(
    prefix="/analysis",
    tags=["analysis"],
)

MAX_PDF_SIZE_BYTES = 5 * 1024 * 1024


async def read_pdf(cv_file: UploadFile) -> str:
    if cv_file.content_type != "application/pdf":
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only PDF files are supported.",
        )

    pdf_content = await cv_file.read(MAX_PDF_SIZE_BYTES + 1)

    if len(pdf_content) > MAX_PDF_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="The PDF must be 5 MB or smaller.",
        )

    try:
        cv_text = extract_text_from_pdf(pdf_content)
    except PdfExtractionError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(error),
        ) from error

    if len(cv_text) > 30000:
        raise HTTPException(422, "Please shorten the CV to 30,000 characters.")
    return cv_text


@router.post("/pdf", response_model=AnalysisResponse)
async def analyse_pdf_application(
    cv_file: Annotated[UploadFile, File()],
    job_description: Annotated[str, Form(min_length=20, max_length=30000)],
    repetition_rules: Annotated[str | None, Form(max_length=40000)] = None,
    experience_rules: Annotated[str | None, Form(max_length=1000)] = None,
) -> AnalysisResponse:
    try:
        experience = (
            ExperienceRules.model_validate_json(experience_rules)
            if experience_rules
            else None
        )
        rules = (
            RepetitionRules.model_validate_json(repetition_rules)
            if repetition_rules
            else None
        )
    except ValidationError as error:
        raise HTTPException(
            422, "Invalid repetition_rules or experience_rules JSON or thresholds."
        ) from error
    cv_text = await read_pdf(cv_file)
    return analyse_application_text(
        cv_text=cv_text,
        job_description=job_description,
        repetition_rules=rules,
        experience_rules=experience,
    )
