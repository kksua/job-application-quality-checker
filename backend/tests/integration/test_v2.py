import json
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from app.main import app
from app.services import ai_tailoring, usage
from fakeredis import FakeRedis
from fastapi.testclient import TestClient

CV = "Python engineer who built internal reporting tools."
JOB = "Seeking a Python developer with cloud experience."
BODY = {"cv_text": CV, "job_description": JOB}


@pytest.fixture
def quota(monkeypatch):
    for k, v in {
        "SUPABASE_URL": "",
        "AI_SIGNING_SECRET": "a" * 32,
        "AI_ENABLED": "true",
        "OPENAI_API_KEY": "fake",
        "OPENAI_MODEL": "gpt-6-luna",
    }.items():
        monkeypatch.setenv(k, v)
    db = FakeRedis()
    monkeypatch.setattr(usage, "redis", db.execute_command)
    create = Mock(
        return_value=SimpleNamespace(
            output_text=json.dumps({"headline": "Python engineer", "summary": CV}),
            usage=SimpleNamespace(input_tokens=4000, output_tokens=1000),
        )
    )
    client = Mock()
    client.return_value.responses.create = create
    monkeypatch.setattr(ai_tailoring, "OpenAI", client)
    return TestClient(app), db, create


def test_quota_and_privacy(quota):
    client, db, create = quota
    assert client.get("/api/ai/usage").json()["remaining"] == 5
    for _ in range(5):
        assert client.post("/api/tailoring", json=BODY).status_code == 200
    assert (
        client.post(
            "/api/tailoring/bullet",
            json={"bullet": "Wrote tools", "cv_context": CV, "job_description": JOB},
        ).status_code
        == 429
    )
    assert client.get("/api/ai/usage").json()["remaining"] == 0
    assert create.call_count == 5
    assert create.call_args.kwargs["store"] is False
    assert create.call_args.kwargs["text"]["format"]["strict"]
    month = min(db.keys(), key=len)
    assert int(db.get(month)) == 4500


def test_monthly_race(quota):
    _, db, _ = quota
    db.set("m", usage.MONTH - usage.HOLD)

    def attempt(n):
        return db.eval(
            usage.SCRIPT, 3, str(n), "ip", "m", usage.HOLD, usage.MONTH, 1, 5
        )

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(attempt, range(12)))
    assert results.count(-1) == 11
    assert int(db.get("m")) == usage.MONTH


def test_unavailable(quota, monkeypatch):
    client, _, create = quota
    monkeypatch.setattr(usage, "redis", Mock(side_effect=TimeoutError))
    assert client.post("/api/tailoring", json=BODY).status_code == 503
    assert client.post("/api/analysis", json=BODY).status_code == 200
    monkeypatch.setenv("AI_ENABLED", "false")
    assert not client.get("/api/ai/usage").json()["available"]
    create.assert_not_called()


@pytest.mark.parametrize(
    ("key", "new"),
    [
        ("company", "New employer"),
        ("degree", "PhD"),
        ("summary", "Expert in Kubernetes"),
    ],
)
def test_unsupported_changes(quota, key, new):
    client, _, create = quota
    create.return_value.output_text = json.dumps(
        {"reply": "Updated", "structured_cv": {key: new}}
    )
    response = client.post(
        "/api/tailoring/conversation",
        json={
            "structured_cv": {key: CV},
            "job_description": JOB,
            "messages": [{"role": "user", "content": "Improve my CV"}],
        },
    )
    assert response.status_code == 502
    create.assert_called_once()


def test_import_fallback(monkeypatch):
    monkeypatch.setattr("app.api.pdf_analysis.extract_text_from_pdf", lambda _: CV)
    client = TestClient(app)
    files = {"cv_file": ("demo.pdf", b"sample", "application/pdf")}
    assert client.post("/api/cv/import/pdf", files=files).json()["structured_cv"]
    monkeypatch.setattr("app.api.cv.parse_cv_text", Mock(side_effect=ValueError))
    assert client.post("/api/cv/import/pdf", files=files).json() == {
        "cv_text": CV,
        "structured_cv": None,
    }


def test_account_quota_and_guest_isolation(quota, monkeypatch):
    from unittest.mock import AsyncMock

    import httpx

    client, _, create = quota
    monkeypatch.setenv("SUPABASE_URL", "https://demo.supabase.co")
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_secret_hidden")
    assert client.get("/api/auth/config").json() == {}
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_demo")
    assert (
        client.get("/api/auth/config").json()["publishableKey"] == "sb_publishable_demo"
    )
    assert client.get("/api/ai/usage").json()["limit"] == 2
    for _ in range(2):
        assert client.post("/api/tailoring", json=BODY).status_code == 200
    assert client.post("/api/tailoring", json=BODY).status_code == 429
    mock = AsyncMock()
    monkeypatch.setattr(httpx.AsyncClient, "get", mock)
    headers = {"Authorization": "Bearer example"}
    mock.return_value = httpx.Response(401)
    assert client.post("/api/tailoring", json=BODY, headers=headers).status_code == 401
    assert create.call_count == 2
    user = {
        "id": "cf430e57-e842-43c5-ab57-f5e4210fa85d",
        "email_confirmed_at": "2026-01-01",
    }
    mock.return_value = httpx.Response(
        200,
        request=httpx.Request("GET", "https://demo.supabase.co/auth/v1/user"),
        json=user,
    )
    assert client.post("/api/tailoring", json=BODY, headers=headers).status_code == 200
    second = TestClient(app)
    assert second.get("/api/ai/usage", headers=headers).json()["remaining"] == 4
    assert client.get("/api/ai/usage").json()["remaining"] == 0
    mock.side_effect = httpx.ConnectTimeout("unavailable")
    assert client.post("/api/tailoring", json=BODY, headers=headers).status_code == 503
    assert create.call_count == 3
