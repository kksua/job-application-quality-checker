"""Guest and account quotas. Redis stores keyed digests and microdollars only."""

import hashlib
import hmac
import os
import secrets
from collections.abc import AsyncIterator
from contextlib import suppress
from contextvars import ContextVar
from datetime import UTC, datetime

import httpx
from fastapi import HTTPException, Request, Response

from app.api.auth import identity

MONTH = 4_500_000
# Max 40 KB input + instructions/schema, 6000 output tokens. No SDK retries.
HOLD = 10_000
COOKIE = "joblyst_visitor"
_identity: ContextVar[tuple[str, str, int]] = ContextVar("visitor")
SCRIPT = """
local function count(i) return tonumber(redis.call('GET',KEYS[i]) or '0') end
local left = math.max(0, math.min(tonumber(ARGV[4])-count(1), 25-count(2)))
if count(3)+tonumber(ARGV[1]) > tonumber(ARGV[2]) then return -1 end
if ARGV[3]=='1' and left>0 then
    for i=1,2 do
        redis.call('INCR',KEYS[i])
        redis.call('EXPIRE',KEYS[i],172800)
    end
    redis.call('INCRBY',KEYS[3],ARGV[1])
    redis.call('EXPIRE',KEYS[3],3456000)
end
return left
"""


def digest(value: str) -> str:
    return hmac.new(
        os.environ["AI_SIGNING_SECRET"].encode(), value.encode(), hashlib.sha256
    ).hexdigest()


async def visitor(request: Request, response: Response) -> AsyncIterator[None]:
    response.headers["Cache-Control"] = "private, no-store"
    account, limit = await identity(request)
    request.state.ai_limit = limit
    if len(os.getenv("AI_SIGNING_SECRET", "")) < 32:
        yield
        return
    cookie = request.cookies.get(COOKIE, "")
    uid, _, sig = cookie.partition(".")
    if account:
        uid = digest("account:" + account)
    elif len(uid) != 32 or not hmac.compare_digest(sig.encode(), digest(uid).encode()):
        uid = secrets.token_hex(16)
        response.set_cookie(
            COOKIE,
            uid + "." + digest(uid),
            httponly=True,
            secure=request.url.scheme == "https" or bool(os.getenv("VERCEL")),
            samesite="lax",
            max_age=86400 * 30,
        )
    ip = request.client.host if request.client else "unknown"
    if os.getenv("VERCEL"):
        ip = request.headers.get("x-real-ip", ip)
    token = _identity.set((uid, digest("ip:" + ip), limit))
    try:
        yield
    finally:
        _identity.reset(token)


def redis(*args: object) -> int:
    url = os.environ["UPSTASH_REDIS_REST_URL"]
    if not url.startswith("https://"):
        raise ValueError("Invalid Redis URL")
    r = httpx.post(
        url,
        json=args,
        headers={"Authorization": "Bearer " + os.environ["UPSTASH_REDIS_REST_TOKEN"]},
        timeout=3,
    )
    r.raise_for_status()
    return int(r.json()["result"])


def allowance(reserve: bool = False) -> tuple[int, str]:
    unavailable = HTTPException(
        503, "AI is unavailable. You can still analyse, edit and export your CV."
    )
    if (
        os.getenv("AI_ENABLED", "false").lower() != "true"
        or not os.getenv("OPENAI_API_KEY")
        or os.getenv("OPENAI_MODEL", "gpt-6-luna") not in {"gpt-6-luna"}
    ):
        raise unavailable
    try:
        uid, ip, limit = _identity.get()
        now = datetime.now(UTC)
        day = f"joblyst:{{ai}}:{now:%Y%m%d}:"
        month = f"joblyst:{{ai}}:{now:%Y%m}"
        left = redis(
            "EVAL",
            SCRIPT,
            3,
            day + uid,
            day + ip,
            month,
            HOLD,
            MONTH,
            int(reserve),
            limit,
        )
    except Exception:
        raise unavailable from None
    if left < 0:
        raise unavailable
    if reserve and not left:
        raise HTTPException(
            429, "Daily AI allowance used. Try again after midnight UTC."
        )
    return left, month


def settle(month: str, inputs: int, outputs: int) -> None:
    # Round up at $0.10 / $0.50 per million tokens, including cached inputs.
    cost = (inputs + 5 * outputs + 9) // 10
    # Leave the reservation in place if settlement fails.
    with suppress(Exception):
        redis("INCRBY", month, cost - HOLD)
