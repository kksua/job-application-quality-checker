"""Public client settings and optional Supabase bearer authentication."""

import os
import re
from uuid import UUID

import httpx
from fastapi import APIRouter, HTTPException, Request, Response

router = APIRouter()


def settings() -> tuple[str, str] | None:
    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
    # Only the public key format may be returned to the browser.
    if not re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co", url) or not re.fullmatch(
        r"sb_publishable_[a-zA-Z0-9_-]+", key
    ):
        return None
    return url, key


@router.get("/auth/config")
def config(response: Response) -> dict[str, str]:
    response.headers["Cache-Control"] = "no-store"
    provider = settings()
    if not provider:
        return {}
    url, key = provider
    return {"url": url, "publishableKey": key}


async def identity(request: Request) -> tuple[str | None, int]:
    provider = settings()
    auth = request.headers.get("authorization")
    if auth is None:
        return None, 2 if provider else 5
    invalid = HTTPException(401, "Your session is invalid or expired. Sign in again.")
    scheme, _, token = auth.partition(" ")
    if not provider or scheme.lower() != "bearer" or not token or len(token) > 16384:
        raise invalid
    url, key = provider
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            response = await client.get(
                url + "/auth/v1/user",
                headers={"apikey": key, "Authorization": "Bearer " + token},
            )
        if response.status_code in {400, 401, 403, 404}:
            raise invalid
        response.raise_for_status()
        user = response.json()
        if not user.get("email_confirmed_at") or user.get("is_anonymous"):
            raise HTTPException(403, "Verify your email before using account AI.")
        return str(UUID(user["id"])), 5
    except (httpx.HTTPError, ValueError, TypeError, AttributeError, KeyError) as exc:
        raise HTTPException(
            503, "Account verification is temporarily unavailable."
        ) from exc
