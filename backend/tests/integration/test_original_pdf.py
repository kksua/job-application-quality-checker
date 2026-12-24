import json
from io import BytesIO

import pytest
from app.main import app
from fastapi.testclient import TestClient
from pypdf import PdfReader
from reportlab.pdfgen.canvas import Canvas

client = TestClient(app)


@pytest.fixture
def cv():
    stream = BytesIO()
    canvas = Canvas(stream, pagesize=(600, 810))
    canvas.setFillColor("#404080")
    canvas.setFont("Helvetica-Bold", 16)
    canvas.drawString(40, 765, "Software Engineer")
    canvas.setFont("Helvetica", 11)
    canvas.drawString(40, 730, "Developed a reporting dashboard for a growing company")
    canvas.drawString(40, 716, "using React and Python.")
    canvas.drawString(420, 730, "Skills")
    canvas.showPage()
    canvas.drawString(40, 720, "Second page")
    canvas.save()
    return stream.getvalue()


def call(content, edits=None, page=0, export=False):
    return client.post(
        "/api/cv/original",
        files={"cv_file": ("cv.pdf", content, "application/pdf")},
        data={"edits": json.dumps(edits or {}), "page": page, "export": export},
    )


def test_geometry_and_export(cv):
    result = call(cv).json()
    assert result["pages"] == 2
    assert result["image"].startswith("iVBOR")
    title = result["blocks"][0]
    assert title["original"]["text"] == "Software Engineer"
    assert title["original"]["color"] == "#404080"
    assert title["original"]["bold"]
    assert title["left"] == 40
    assert len(result["blocks"]) == 4
    assert result["blocks"][1]["original"]["text"].endswith("using React and Python.")
    assert call(cv, export=True).content == cv
    change = {
        title["id"]: {
            **title["original"],
            "text": "Développeuse",
            "italic": True,
            "align": "right",
        }
    }
    assert call(cv, change).json()["image"] != result["image"]
    assert call(cv, change, page=1).json()["image"] == call(cv, page=1).json()["image"]
    response = call(cv, change, export=True)
    assert response.headers["content-type"] == "application/pdf"
    doc = PdfReader(BytesIO(response.content))
    text = doc.pages[0].extract_text()
    assert text.startswith("Développeuse")
    assert "Software Engineer" not in text
    assert "Skills" in text
    assert "Second page" in doc.pages[1].extract_text()


def test_overflow_is_blocked(cv):
    block = call(cv).json()["blocks"][0]
    changes = {block["id"]: {**block["original"], "text": "Long title " * 30}}
    assert call(cv, changes).json()["overflow"] == [block["id"]]
    assert call(cv, changes, export=True).status_code == 422
    assert call(cv, {"missing": block["original"]}).status_code == 422
    assert call(cv, page=2).status_code == 422
    assert call(b"not PDF").status_code == 422


def test_skill_edit_preserves_embedded_fonts_and_unedited_pixels():
    import base64
    from pathlib import Path

    import reportlab
    from PIL import Image, ImageChops
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont

    fonts = Path(reportlab.__file__).parent / "fonts"
    pdfmetrics.registerFont(TTFont("BodyTest", str(fonts / "Vera.ttf")))
    pdfmetrics.registerFont(TTFont("BoldTest", str(fonts / "VeraBd.ttf")))
    stream = BytesIO()
    canvas = Canvas(stream, pagesize=(600, 810))
    canvas.translate(15, 10)
    canvas.scale(0.95, 0.95)
    canvas.setFont("BoldTest", 14)
    canvas.drawString(20, 760, "Summary")
    canvas.setFont("BodyTest", 11)
    summary = "Engineering graduate • développement, RAG and testing."
    canvas.drawString(20, 730, summary)
    canvas.setFont("BoldTest", 12)
    canvas.drawString(20, 670, "Programming & Data")
    canvas.drawString(320, 670, "AI & Prototyping")
    canvas.setFont("BodyTest", 10)
    canvas.drawString(20, 650, "Python, SQL, JavaScript, PostgreSQL")
    canvas.drawString(320, 650, "RAG, Gemini API, FastAPI")
    canvas.drawString(20, 500, "Rivière Yuan EdTech")
    canvas.save()
    source = stream.getvalue()
    original = call(source).json()
    skill = next(
        b for b in original["blocks"] if b["original"]["text"].startswith("Python")
    )
    changes = {skill["id"]: {**skill["original"], "text": "Python, SQL, TypeScript"}}
    preview = call(source, changes).json()
    assert not preview["overflow"]
    before = Image.open(BytesIO(base64.b64decode(original["image"])))
    after = Image.open(BytesIO(base64.b64decode(preview["image"])))
    left, top, right, bottom = ImageChops.difference(before, after).getbbox()
    assert left >= 60 and right < 600 and top > 330 and bottom < 390
    exported = call(source, changes, export=True).content
    text = PdfReader(BytesIO(exported)).pages[0].extract_text()
    assert summary in text
    assert "Rivière Yuan EdTech" in text
    assert "RAG, Gemini API, FastAPI" in text
    assert "Python, SQL, TypeScript" in text
    assert "PostgreSQL" not in text
    assert call(exported).json()["image"] == preview["image"]
    # Edited text must reference the very same embedded font, not Helvetica.
    original_page = PdfReader(BytesIO(source)).pages[0]
    edited_page = PdfReader(BytesIO(exported)).pages[0]
    fonts_before = original_page["/Resources"]["/Font"]
    fonts_after = edited_page["/Resources"]["/Font"]
    assert set(fonts_before) == set(fonts_after)
    used = []
    edited_page.extract_text(
        visitor_text=lambda text, cm, tm, font, size: used.append((text, font))
    )
    edited_font = next(font for text, font in used if "Python, SQL, TypeScript" in text)
    assert "BitstreamVeraSans-Roman" in edited_font["/BaseFont"]
    assert edited_font["/FontDescriptor"]["/FontFile2"].get_data() == next(
        value.get_object()["/FontDescriptor"]["/FontFile2"].get_data()
        for value in fonts_before.values()
        if "BitstreamVeraSans-Roman" in value.get_object()["/BaseFont"]
    )
    # A missing glyph cannot silently trigger a different font.
    unsupported = {skill["id"]: {**skill["original"], "text": "Python, SQL, Łódź"}}
    response = call(source, unsupported)
    assert response.status_code == 422
    assert "original PDF font" in response.json()["detail"]


def test_rejects_changes_to_unselected_content(cv, monkeypatch):
    from app.services import original_pdf

    patch = original_pdf._patch

    def damage(page, changes, expected):
        patch(page, {**changes, 1: None}, expected)

    block = call(cv).json()["blocks"][0]
    changes = {block["id"]: {**block["original"], "text": "New title"}}
    monkeypatch.setattr(original_pdf, "_patch", damage)
    for export in (False, True):
        response = call(cv, changes, export=export)
        assert response.status_code == 422
        assert "affected other PDF content" in response.json()["detail"]


def test_text_edit_preserves_cid_font_with_non_unicode_glyph_codes():
    from pathlib import Path

    import reportlab
    from pypdf import PdfWriter
    from pypdf.generic import (
        ArrayObject,
        DecodedStreamObject,
        DictionaryObject,
        NameObject,
        NumberObject,
        TextStringObject,
    )
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont

    font_path = Path(reportlab.__file__).parent / "fonts" / "Vera.ttf"
    pdfmetrics.registerFont(TTFont("CidSource", str(font_path)))
    stream = BytesIO()
    canvas = Canvas(stream, pagesize=(600, 810))
    canvas.setFont("CidSource", 11)
    canvas.drawString(40, 730, "Python React")
    canvas.save()
    writer = PdfWriter(clone_from=BytesIO(stream.getvalue()))
    page = writer.pages[0]
    simple = next(
        font.get_object()
        for font in page["/Resources"]["/Font"].values()
        if font.get_object()["/Subtype"] == "/TrueType"
    )
    embedded = TTFont("CidEmbedded", str(font_path))
    font_program = DecodedStreamObject()
    font_program.set_data(font_path.read_bytes())
    simple["/FontDescriptor"][NameObject("/FontFile2")] = writer._add_object(
        font_program
    )
    codes = {char: 256 + i for i, char in enumerate(sorted(set("Python React")))}
    glyphs = bytearray((max(codes.values()) + 1) * 2)
    for char, code in codes.items():
        glyphs[code * 2 : code * 2 + 2] = embedded.face.charToGlyph[ord(char)].to_bytes(
            2, "big"
        )
    glyph_map = DecodedStreamObject()
    glyph_map.set_data(bytes(glyphs))
    widths = ArrayObject()
    for char, code in codes.items():
        widths.extend(
            [
                NumberObject(code),
                ArrayObject([NumberObject(round(embedded.face.charWidths[ord(char)]))]),
            ]
        )
    descendant = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/CIDFontType2"),
            NameObject("/BaseFont"): simple["/BaseFont"],
            NameObject("/FontDescriptor"): simple["/FontDescriptor"],
            NameObject("/CIDSystemInfo"): DictionaryObject(
                {
                    NameObject("/Registry"): TextStringObject("Adobe"),
                    NameObject("/Ordering"): TextStringObject("Identity"),
                    NameObject("/Supplement"): NumberObject(0),
                }
            ),
            NameObject("/CIDToGIDMap"): writer._add_object(glyph_map),
            NameObject("/W"): widths,
        }
    )
    cmap = DecodedStreamObject()
    mappings = "\n".join(
        f"<{code:04x}> <{ord(char):04x}>" for char, code in codes.items()
    )
    cmap.set_data(
        (
            "/CIDInit /ProcSet findresource begin 12 dict begin begincmap\n"
            "/CMapName /Test def /CMapType 2 def\n"
            "1 begincodespacerange <0000> <ffff> endcodespacerange\n"
            f"{len(codes)} beginbfchar\n{mappings}\nendbfchar\n"
            "endcmap CMapName currentdict /CMap defineresource pop end end"
        ).encode()
    )
    composite = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type0"),
            NameObject("/BaseFont"): simple["/BaseFont"],
            NameObject("/Encoding"): NameObject("/Identity-H"),
            NameObject("/DescendantFonts"): ArrayObject(
                [writer._add_object(descendant)]
            ),
            NameObject("/ToUnicode"): writer._add_object(cmap),
        }
    )
    page["/Resources"]["/Font"][NameObject("/CidTest")] = writer._add_object(composite)
    content = DecodedStreamObject()
    raw_text = b"".join(codes[char].to_bytes(2, "big") for char in "Python React")
    content.set_data(
        b"BT /CidTest 11 Tf 40 730 Td <" + raw_text.hex().encode() + b"> Tj ET"
    )
    page.replace_contents(content)
    output = BytesIO()
    writer.write(output)
    source = output.getvalue()
    original = call(source)
    assert original.status_code == 200, original.text
    block = original.json()["blocks"][0]
    assert block["original"]["text"] == "Python React"
    changes = {block["id"]: {**block["original"], "text": "React Python"}}
    result = call(source, changes, export=True)
    assert result.status_code == 200, result.text
    document = PdfReader(BytesIO(result.content))
    assert document.pages[0].extract_text() == "React Python"
    assert not any(
        key.startswith("/Joblyst") for key in document.pages[0]["/Resources"]["/Font"]
    )
