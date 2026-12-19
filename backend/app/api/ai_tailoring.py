from fastapi import APIRouter, Depends, HTTPException, Request

from app.schemas.analysis import (
    BulletRewriteRequest,
    BulletRewriteResponse,
    CvConversationRequest,
    CvConversationResponse,
    TailoringRequest,
    TailoringResponse,
)
from app.services.ai_tailoring import (
    generate_bullet_rewrite,
    generate_cv_conversation_response,
    generate_tailoring_suggestion,
)
from app.services.usage import allowance, visitor

router = APIRouter(dependencies=[Depends(visitor)])


@router.get("/ai/usage")
def usage(request: Request) -> dict[str, int | bool]:
    try:
        left, _ = allowance()
        return {"available": True, "remaining": left, "limit": request.state.ai_limit}
    except HTTPException:
        return {"available": False, "remaining": 0, "limit": request.state.ai_limit}


@router.post(
    "/tailoring",
    response_model=TailoringResponse,
)
def generate_tailoring(
    request: TailoringRequest,
) -> TailoringResponse:
    try:
        suggestion = generate_tailoring_suggestion(
            cv_text=request.cv_text,
            job_description=request.job_description,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="AI tailoring could not be generated.",
        ) from exc

    return TailoringResponse(
        headline=suggestion.headline,
        summary=suggestion.summary,
    )


@router.post(
    "/tailoring/bullet",
    response_model=BulletRewriteResponse,
)
def rewrite_bullet(
    request: BulletRewriteRequest,
) -> BulletRewriteResponse:
    try:
        suggestion = generate_bullet_rewrite(
            bullet=request.bullet,
            **({"action": request.action} if request.action != "bullet" else {}),
            cv_context=request.cv_context,
            job_description=request.job_description,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="AI bullet rewrite could not be generated.",
        ) from exc

    return BulletRewriteResponse(rewritten_bullet=suggestion.rewritten_bullet)


@router.post(
    "/tailoring/conversation",
    response_model=CvConversationResponse,
)
def edit_cv_in_conversation(
    request: CvConversationRequest,
) -> CvConversationResponse:
    try:
        suggestion = generate_cv_conversation_response(
            structured_cv=request.structured_cv,
            job_description=request.job_description,
            messages=[message.model_dump() for message in request.messages],
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail="The CV could not be updated from this conversation.",
        ) from exc

    return CvConversationResponse(
        reply=suggestion.reply,
        structured_cv=suggestion.structured_cv,
    )
