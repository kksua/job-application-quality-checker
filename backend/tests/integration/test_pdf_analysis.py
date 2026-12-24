from io import BytesIO

from app.main import app
from fastapi.testclient import TestClient
from pypdf import PdfWriter

client = TestClient(app)


def test_pdf_analysis_accepts_and_validates_repetition_configuration(
    monkeypatch,
) -> None:
    async def read_cv(_file):
        return (
            "EXPERIENCE\nDeveloper | Example\n- Developed a dashboard.\n"
            "- Developed REST APIs.\n- Developed automated tests."
        )

    monkeypatch.setattr("app.api.pdf_analysis.read_pdf", read_cv)
    files = {"cv_file": ("cv.pdf", b"test", "application/pdf")}
    data = {"job_description": "Seeking a Python and React developer."}
    default = client.post("/api/analysis/pdf", files=files, data=data)
    assert default.json()["repetition_warnings"][0]["kind"] == "action_verb"
    disabled = client.post(
        "/api/analysis/pdf",
        files=files,
        data={
            **data,
            "repetition_rules": '{"enabled":false}',
        },
    )
    assert disabled.json()["repetition_warnings"] == []
    for invalid in ["not JSON", '{"cv_verb_minimum":0}']:
        assert (
            client.post(
                "/api/analysis/pdf",
                files=files,
                data={
                    **data,
                    "repetition_rules": invalid,
                },
            ).status_code
            == 422
        )


def create_blank_pdf() -> bytes:
    buffer = BytesIO()

    writer = PdfWriter()
    writer.add_blank_page(width=595, height=842)
    writer.write(buffer)

    return buffer.getvalue()


def test_pdf_analysis_rejects_non_pdf_file() -> None:
    response = client.post(
        "/api/analysis/pdf",
        files={
            "cv_file": (
                "cv.txt",
                b"Python developer CV",
                "text/plain",
            )
        },
        data={
            "job_description": ("We need a Python developer with FastAPI experience.")
        },
    )

    assert response.status_code == 415
    assert response.json() == {"detail": "Only PDF files are supported."}


def test_pdf_analysis_rejects_pdf_without_readable_text() -> None:
    response = client.post(
        "/api/analysis/pdf",
        files={
            "cv_file": (
                "cv.pdf",
                create_blank_pdf(),
                "application/pdf",
            )
        },
        data={
            "job_description": ("We need a Python developer with FastAPI experience.")
        },
    )

    assert response.status_code == 422
    assert "No readable text was found" in response.json()["detail"]


def test_pdf_analysis_rejects_short_job_description() -> None:
    response = client.post(
        "/api/analysis/pdf",
        files={
            "cv_file": (
                "cv.pdf",
                create_blank_pdf(),
                "application/pdf",
            )
        },
        data={
            "job_description": "Python",
        },
    )

    assert response.status_code == 422
