from pathlib import Path

from app.main import app
from fastapi.testclient import TestClient

client = TestClient(app)


def test_supplied_cv_uses_contact_address_and_exposes_provenance():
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
    location = result["location_assessment"]
    assert location["status"] == "same_city"
    assert location["candidate_locations"] == ["paris"]
    assert location["job_locations"] == ["paris"]
    assert location["current_location_source"] == "header"
    assert location["evidence"][0]["source"] == "header"
    assert location["work_authorization"]["candidate_status"] == "unknown"
    assert result["score_breakdown"]["location_eligibility"]["score"] == 100
    assert result["experience_assessment"]["score"] == 54


def test_pdf_analysis_uses_same_local_location_assessment(monkeypatch):
    from app.api import pdf_analysis

    async def read_pdf(_):
        return "Alex Martin\nDeveloper\nParis, France\nEXPERIENCE\nEmployer in Berlin"

    monkeypatch.setattr(pdf_analysis, "read_pdf", read_pdf)
    response = client.post(
        "/api/analysis/pdf",
        files={
            "cv_file": ("cv.pdf", b"%PDF-test", "application/pdf"),
        },
        data={"job_description": "Job location: Lyon, France. Hybrid."},
    )
    assert response.status_code == 200
    result = response.json()
    assert result["location_assessment"]["status"] == "different_location"
    assert result["location_assessment"]["candidate_locations"] == ["paris"]
    assert result["score_breakdown"]["location_eligibility"]["score"] is None
