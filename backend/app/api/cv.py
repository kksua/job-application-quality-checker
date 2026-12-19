from typing import Annotated

from fastapi import APIRouter, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, TypeAdapter, ValidationError

from app.api.pdf_analysis import read_pdf
from app.schemas.analysis import AnalysisRequest
from app.schemas.cv import StructuredCv
from app.services.cv_parser import parse_cv_text
from app.services.original_pdf import Edit, LayoutError, Preview, process_pdf

router = APIRouter()


@router.post(
    "/cv/parse",
    response_model=StructuredCv,
)
def parse_cv(
    request: AnalysisRequest,
) -> StructuredCv:
    return parse_cv_text(request.cv_text)


class ImportedCv(BaseModel):
    cv_text: str
    structured_cv: StructuredCv | None


@router.post("/cv/import/pdf")
async def import_pdf(cv_file: UploadFile) -> ImportedCv:
    text = await read_pdf(cv_file)
    try:
        cv = parse_cv_text(text)
    except Exception:
        cv = None
    return ImportedCv(cv_text=text, structured_cv=cv)


@router.post("/cv/original", response_model=Preview)
def original_pdf(
    cv_file: UploadFile,
    edits: Annotated[str, Form(max_length=250000)] = "{}",
    page: Annotated[int, Form(ge=0)] = 0,
    export: Annotated[bool, Form()] = False,
) -> Preview | Response:
    try:
        changes = TypeAdapter(dict[str, Edit]).validate_json(edits)
        result = process_pdf(
            cv_file.file.read(5 * 1024 * 1024 + 1), changes, page, export
        )
    except ValidationError as exc:
        raise HTTPException(422, "Check the edited text and font sizes.") from exc
    except LayoutError as exc:
        raise HTTPException(422, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            422, "Could not edit this PDF safely. Use a Joblyst template."
        ) from exc
    if isinstance(result, bytes):
        return Response(
            result,
            media_type="application/pdf",
            headers={
                "Content-Disposition": "attachment; filename=Joblyst-CV.pdf",
                "Cache-Control": "no-store",
            },
        )
    return result
