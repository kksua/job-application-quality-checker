import json

import pytest
from app.main import app
from fastapi.testclient import TestClient

client = TestClient(app)
CV = """MAYA PERERA
Frontend Developer
EXPERIENCE
Frontend Developer Intern | Example | January 2024 – June 2024
- Developed React user interfaces for a customer dashboard.
"""
JD = "Develop React user interfaces. Minimum 2 years of React experience."


def test_api_exposes_context_tenure_coverage_and_shortfall():
    response = client.post("/api/analysis", json={"cv_text": CV, "job_description": JD})
    assert response.status_code == 200
    result = response.json()
    assessment = result["experience_assessment"]
    assert assessment["score"] == 81
    assert assessment["responsibility_score"] == 100
    assert assessment["duration_score"] == 25
    assert assessment["relevant_months"] == 6
    assert assessment["required_months"] == 24
    assert assessment["assessment_coverage"] == 100
    assert assessment["duration_requirements"][0]["shortfall_months"] == 18
    assert assessment["responsibilities"][0]["evidence"][0]["source"] == "professional"
    assert result["score_breakdown"]["experience_relevance"]["score"] == 81


def test_api_accepts_configurable_experience_weights():
    response = client.post(
        "/api/analysis",
        json={
            "cv_text": CV,
            "job_description": JD,
            "experience_rules": {"responsibility_weight": 0.5, "duration_weight": 0.5},
        },
    )
    assert response.status_code == 200
    assert response.json()["experience_assessment"]["score"] == 62


@pytest.mark.parametrize(
    "rules",
    [
        {"responsibility_weight": 0.5},
        {"duration_weight": -1},
        {"responsibility_weight": 0, "duration_weight": 0},
        {"unknown_field": 1},
    ],
)
def test_invalid_experience_rules_return_validation_error(rules):
    assert (
        client.post(
            "/api/analysis",
            json={"cv_text": CV, "job_description": JD, "experience_rules": rules},
        ).status_code
        == 422
    )


def test_pdf_analysis_uses_the_same_experience_rules(monkeypatch):
    from app.api import pdf_analysis

    async def read_pdf(_):
        return CV

    monkeypatch.setattr(pdf_analysis, "read_pdf", read_pdf)
    response = client.post(
        "/api/analysis/pdf",
        files={"cv_file": ("cv.pdf", b"%PDF-test", "application/pdf")},
        data={
            "job_description": JD,
            "experience_rules": json.dumps(
                {"responsibility_weight": 0.5, "duration_weight": 0.5}
            ),
        },
    )
    assert response.status_code == 200
    assert response.json()["experience_assessment"]["score"] == 62
    invalid = client.post(
        "/api/analysis/pdf",
        files={"cv_file": ("cv.pdf", b"%PDF-test", "application/pdf")},
        data={"job_description": JD, "experience_rules": '{"duration_weight": -1}'},
    )
    assert invalid.status_code == 422


def test_supplied_junior_fullstack_case_uses_corrected_responsibilities():
    from pathlib import Path

    fixture = Path(__file__).parents[1] / "fixtures"
    response = client.post(
        "/api/analysis",
        json={
            "cv_text": (fixture / "junior_fullstack_candidate.txt").read_text(),
            "job_description": (fixture / "junior_fullstack_jd.txt").read_text(),
        },
    )
    assert response.status_code == 200
    result = response.json()
    assert result["score_breakdown"]["experience_relevance"]["score"] == 54
    assessment = result["experience_assessment"]
    assert assessment["required_months"] is None
    assert len(assessment["responsibilities"]) == 12
    assert any(
        item["match_level"] == "partial" for item in assessment["responsibilities"]
    )
