from app.main import app
from fastapi.testclient import TestClient

client = TestClient(app)


def test_analysis_endpoint_returns_skill_analysis() -> None:
    response = client.post(
        "/api/analysis",
        json={
            "cv_text": ("Python developer with React and PostgreSQL experience."),
            "job_description": (
                "We need Python, FastAPI, PostgreSQL and Docker experience."
            ),
        },
    )

    assert response.status_code == 200

    result = response.json()

    assert result["matching_skills"] == ["postgresql", "python"]
    assert result["missing_skills"] == ["docker", "fastapi"]
    assert result["vague_phrases"] == []
    assert result["repeated_words"] == {}
    assert result["bullet_issues"] == []
    assert result["match_score"] == 50

    assert "ats_readiness_score" in result
    assert "ats_issues" in result
    assert "ats_passed_checks" in result

    assert "score_breakdown" in result

    assert result["score_breakdown"]["technical_skills"]["score"] == 50
    assert result["score_breakdown"]["technical_skills"]["weight"] == 45

    assert result["score_breakdown"]["experience_relevance"]["weight"] == 25
    assert result["score_breakdown"]["role_alignment"]["weight"] == 15
    assert result["score_breakdown"]["education_qualifications"]["weight"] == 10

    assert result["score_breakdown"]["location_eligibility"]["score"] is None
    assert result["score_breakdown"]["location_eligibility"]["weight"] == 5


def test_analysis_endpoint_rejects_short_cv_text() -> None:
    response = client.post(
        "/api/analysis",
        json={
            "cv_text": "Python",
            "job_description": ("We need a Python developer with FastAPI experience."),
        },
    )

    assert response.status_code == 422


def test_analysis_endpoint_detects_text_quality_problems() -> None:
    response = client.post(
        "/api/analysis",
        json={
            "cv_text": (
                "I am a hard-working team player. I worked on Python "
                "projects. Python was used for automation. Python helped "
                "with various tasks."
            ),
            "job_description": (
                "We need a Python developer with automation experience."
            ),
        },
    )

    assert response.status_code == 200

    result = response.json()

    assert "hard-working" in result["vague_phrases"]
    assert "team player" in result["vague_phrases"]
    assert "various tasks" in result["vague_phrases"]
    assert result["repeated_words"] == {}
    assert result["repetition_warnings"] == []


def test_analysis_endpoint_returns_bullet_issues() -> None:
    response = client.post(
        "/api/analysis",
        json={
            "cv_text": (
                "- Reduced manual review time by 60% using FastAPI.\n"
                "- Worked on projects.\n"
                "- Responsible for various tasks."
            ),
            "job_description": (
                "We need a Python and FastAPI developer with testing experience."
            ),
        },
    )

    assert response.status_code == 200

    result = response.json()

    assert len(result["bullet_issues"]) == 2
    assert result["bullet_issues"][0]["bullet"] == "Worked on projects."
    assert result["bullet_issues"][1]["bullet"] == "Responsible for various tasks."


def test_analysis_endpoint_returns_ats_readiness_results() -> None:
    response = client.post(
        "/api/analysis",
        json={
            "cv_text": (
                "Supipi Amarajeeva\n"
                "supipi@example.com\n"
                "+33 6 12 34 56 78\n\n"
                "Experience\n"
                "- Developed a FastAPI application.\n\n"
                "Education\n"
                "- Engineering degree.\n\n"
                "Skills\n"
                "- Python, React, PostgreSQL."
            ),
            "job_description": ("We need a Python developer with FastAPI experience."),
        },
    )

    assert response.status_code == 200

    result = response.json()

    assert result["ats_readiness_score"] == 100
    assert result["ats_issues"] == []
    assert "Email address detected" in result["ats_passed_checks"]
    assert result["contact_issues"] == []
    assert "Experience section detected" in result["ats_passed_checks"]
    assert "Education section detected" in result["ats_passed_checks"]
    assert "Skills section detected" in result["ats_passed_checks"]


def test_analysis_combines_skill_and_role_alignment_scores() -> None:
    response = client.post(
        "/api/analysis",
        json={
            "cv_text": ("Full-Stack Developer with Python and React experience."),
            "job_description": (
                "We are hiring a Full-Stack Developer with Python, "
                "React, Docker and AWS experience."
            ),
        },
    )

    assert response.status_code == 200

    data = response.json()

    assert data["matching_skills"] == ["python", "react"]
    assert data["missing_skills"] == ["aws", "docker"]

    # Technical skills: 50
    # Role alignment: 100
    # Experience relevance may also be detected depending on wording.
    assert "score_breakdown" in data
    assert data["score_breakdown"]["technical_skills"]["score"] == 50
    assert data["score_breakdown"]["technical_skills"]["weight"] == 45
    assert data["score_breakdown"]["role_alignment"]["score"] == 100
    assert data["score_breakdown"]["role_alignment"]["weight"] == 15

    assert data["match_score"] == 62


def test_repetition_rules_do_not_change_job_match_score() -> None:
    payload = {
        "cv_text": "EXPERIENCE\nDeveloper | Example\n- Developed React interfaces.\n"
        "- Developed Python APIs.\n- Developed regression tests.",
        "job_description": "Seeking a developer with React and Python experience.",
    }
    enabled = client.post("/api/analysis", json=payload).json()
    disabled = client.post(
        "/api/analysis", json={**payload, "repetition_rules": {"enabled": False}}
    ).json()
    assert enabled["repetition_warnings"][0]["kind"] == "action_verb"
    assert disabled["repetition_warnings"] == []
    assert enabled["match_score"] == disabled["match_score"]
    assert enabled["score_breakdown"] == disabled["score_breakdown"]
    assert enabled["ats_readiness_score"] == disabled["ats_readiness_score"]
    assert (
        client.post(
            "/api/analysis", json={**payload, "repetition_rules": {"phrase_minimum": 0}}
        ).status_code
        == 422
    )


def test_scope_evidence_and_optional_phone_do_not_penalise_match_or_ats() -> None:
    cv = (
        "Maya Perera\nmaya@example.com\nSUMMARY\nPython developer.\n"
        "EXPERIENCE\nDeveloper | Example\n"
        "- Developed Python APIs for 150 customers.\n"
        "EDUCATION\nSoftware Engineering Degree\nSKILLS\nPython"
    )
    job = "Develop Python APIs for a reporting application."
    without_phone = client.post(
        "/api/analysis", json={"cv_text": cv, "job_description": job}
    ).json()
    with_phone = client.post(
        "/api/analysis",
        json={"cv_text": cv + "\n+33 6 12 34 56 78", "job_description": job},
    ).json()
    assert without_phone["bullet_evidence"][0]["quantification"] == "scope"
    assert (
        without_phone["ats_readiness_score"] == with_phone["ats_readiness_score"] == 100
    )
    assert without_phone["match_score"] == with_phone["match_score"]
    assert without_phone["contact_issues"][0]["severity"] == "low"
    assert with_phone["contact_issues"] == []
    assert not any(
        "phone" in issue["message"].lower() for issue in without_phone["ats_issues"]
    )
    assert not any(
        "scope detail" in issue
        for item in without_phone["bullet_issues"]
        for issue in item["issues"]
    )


def test_reported_defects_with_timeframe_are_a_quantified_outcome() -> None:
    bullet = (
        "Responsible for frontend maintenance, resolving 18 reported defects "
        "over six months."
    )
    response = client.post(
        "/api/analysis",
        json={
            "cv_text": "EXPERIENCE\nFrontend Developer | Example Studio\n- " + bullet,
            "job_description": "Frontend development and application maintenance.",
        },
    )
    assert response.status_code == 200
    result = response.json()
    assert result["bullet_evidence"][0]["quantification"] == "outcome"
    assert result["bullet_evidence"][0]["evidence"] == [
        {"text": "18 reported defects", "kind": "outcome"},
    ]
    assert not any(
        "scope detail" in issue or "measurable impact" in issue
        for item in result["bullet_issues"]
        for issue in item["issues"]
    )
