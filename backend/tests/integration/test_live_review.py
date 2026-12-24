import pytest
from app.main import app
from fastapi.testclient import TestClient

client = TestClient(app)
CV = """MAYA PERERA
Frontend Developer
maya@example.com
Paris, France

SUMMARY
Developer building customer-facing applications.

EXPERIENCE
Frontend Intern | Example | March–June 2026
- Developed a customer dashboard.

EDUCATION
Software Engineering Degree | 2026

SKILLS
React, TypeScript, Python
"""


def test_live_review_removes_resolved_issues_and_detects_new_ones() -> None:
    original = client.post("/api/analysis/review", json={"cv_text": CV}).json()
    assert any(
        "outcome or scope" in issue
        for bullet in original["bullet_issues"]
        for issue in bullet["issues"]
    )
    improved = CV.replace(
        "Developed a customer dashboard.",
        "Developed 12 dashboard components, reducing duplicate code by 25%.",
    )
    refreshed = client.post("/api/analysis/review", json={"cv_text": improved})
    assert refreshed.status_code == 200
    assert refreshed.json()["bullet_issues"] == []
    assert refreshed.json()["bullet_evidence"][0]["quantification"] == "outcome"
    new_issue = improved.replace(
        "React, TypeScript, Python",
        "React, TypeScript, Python\n\nPROJECTS\nSupport Assistant | 2026\n"
        "- Worked on various tasks for a customer application.",
    )
    latest = client.post("/api/analysis/review", json={"cv_text": new_issue}).json()
    assert any(
        "Worked on various tasks" in bullet["bullet"]
        for bullet in latest["bullet_issues"]
    )
    assert "various tasks" in latest["vague_phrases"]
    assert "match_score" not in latest
    assert "score_breakdown" not in latest


def test_live_review_matches_full_analysis_writing_checks() -> None:
    review = client.post("/api/analysis/review", json={"cv_text": CV}).json()
    full = client.post(
        "/api/analysis",
        json={
            "cv_text": CV,
            "job_description": "Seeking a frontend developer with React skills.",
        },
    ).json()
    assert review == {key: full[key] for key in review}


@pytest.mark.parametrize("text", ["short", "a" * 30001])
def test_live_review_validates_text_length(text: str) -> None:
    assert (
        client.post("/api/analysis/review", json={"cv_text": text}).status_code == 422
    )


def test_full_and_live_analysis_accept_the_requested_action_verbs() -> None:
    cv = CV.replace(
        "- Developed a customer dashboard.",
        "• Performed unit and functional testing across developed platform features.\n"
        "- Optimised PostgreSQL pagination, reducing response time by 70%.\n"
        "1. Collaborated with clients to clarify requirements "
        "and prioritise improvements.\n"
        "▪ Combined open data with customer feedback for an interactive prototype.",
    )
    for endpoint in ("/api/analysis", "/api/analysis/review"):
        response = client.post(
            endpoint,
            json={
                "cv_text": cv,
                "job_description": "Seeking a frontend developer with React skills.",
            },
        )
        assert response.status_code == 200
        result = response.json()
        assert len(result["bullet_evidence"]) == 4
        assert not any(
            "Bullet does not start with a strong action verb" in bullet["issues"]
            for bullet in result["bullet_issues"]
        )
