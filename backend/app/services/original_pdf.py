"""Edit horizontal PDF text in place, keeping untouched page artwork and text."""

import base64
import ctypes
import io
import re
from dataclasses import dataclass, field
from threading import Lock
from typing import Any, Literal

import pypdfium2 as pdfium  # type: ignore[import-untyped]
import pypdfium2.raw as raw  # type: ignore[import-untyped]
from PIL import ImageChops
from pydantic import BaseModel, Field
from pypdf import PdfWriter, Transformation
from pypdf.generic import (
    ByteStringObject,
    ContentStream,
    DictionaryObject,
    FloatObject,
    NameObject,
    NumberObject,
)
from pypdf.generic._font import Font
from reportlab.pdfbase.pdfmetrics import stringWidth  # type: ignore[import-untyped]

# PDFium cannot run concurrently in one process.
_pdf_lock = Lock()


class LayoutError(ValueError):
    pass


class Edit(BaseModel):
    text: str = Field(max_length=3000)
    size: float = Field(ge=4, le=150)
    bold: bool
    italic: bool
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    align: Literal["left", "center", "right"] = "left"


class Block(BaseModel):
    id: str
    page: int
    left: float
    top: float
    width: float
    height: float
    original: Edit
    fitted: float | None = None


class Preview(BaseModel):
    blocks: list[Block]
    pages: int
    image: str
    width: float
    height: float
    overflow: list[str]


@dataclass
class Line:
    x: float
    y: float
    right: float
    size: float
    text: str
    font: str
    color: str
    bold: bool
    objects: list[int] = field(default_factory=list)


def _color(obj: Any) -> str:
    channels = [ctypes.c_uint() for _ in range(4)]
    if not raw.FPDFPageObj_GetFillColor(obj, *channels):
        return "#000000"
    return "#" + "".join(f"{c.value:02x}" for c in channels[:3])


def _lines(page: Any) -> tuple[list[Line], int]:
    rows: list[Line] = []
    text = page.get_textpage()
    try:
        count = 0
        for obj in page.get_objects(textpage=text):
            if obj.type != raw.FPDF_PAGEOBJ_TEXT:
                continue
            index = count
            count += 1
            value = obj.extract().strip()
            if not value:
                continue
            a, b, c, d, x, y = obj.get_matrix().get()
            if obj.level or abs(b) > 0.01 or abs(c) > 0.01 or a <= 0 or d <= 0:
                raise LayoutError(
                    "This PDF has rotated or nested text. Use a Joblyst template."
                )
            size = obj.get_font_size() * d
            if not 4 <= size <= 150:
                raise LayoutError("Unsupported text size. Use a Joblyst template.")
            font = obj.get_font()
            face = font.get_base_name().lower()
            right = obj.get_bounds()[2]
            if right <= x:
                continue
            rows.append(
                Line(
                    x,
                    y,
                    right,
                    size,
                    value,
                    face,
                    _color(obj),
                    font.get_weight() >= 600 or "bold" in face,
                    [index],
                )
            )
    finally:
        text.close()
    # Group fragments by baseline and keep columns separated by whitespace.
    lines: list[Line] = []
    for span in sorted(rows, key=lambda s: (round(-s.y), s.x)):
        prev = lines[-1] if lines else None
        if (
            prev
            and abs(prev.y - span.y) < 1.2
            and -1 <= span.x - prev.right <= span.size * 0.85
        ):
            gap = span.x - prev.right
            prev.text += (" " if gap > span.size * 0.16 else "") + span.text
            prev.right = max(prev.right, span.right)
            prev.objects.extend(span.objects)
        else:
            lines.append(span)
    return lines, count


def _groups(lines: list[Line]) -> list[list[Line]]:
    groups: list[list[Line]] = []
    for line in lines:
        # Match wrapped body lines even when another column intervenes.
        joined = False
        for group in reversed(groups):
            prev = group[-1]
            if prev.y - line.y > 1.68 * line.size:
                break
            if (
                0.85 * line.size < prev.y - line.y
                and abs(prev.size - line.size) < 0.4
                and prev.bold == line.bold
                and prev.color == line.color
                and abs(line.x - prev.x) < line.size * 1.6
                and len(prev.text) > 44
                and not prev.text.endswith((".", "!", "?", ":"))
                and not re.match(r"^(?:[•▪‣–-]|\d+[.)] )", line.text)
            ):
                group.append(line)
                joined = True
                break
        if not joined:
            groups.append([line])
    return groups


def _font(line: Line, edit: Edit) -> str:
    if "times" in line.font or "georgia" in line.font:
        return (
            ("Times-BoldItalic" if edit.bold else "Times-Italic")
            if edit.italic
            else ("Times-Bold" if edit.bold else "Times-Roman")
        )
    family = "Courier" if "courier" in line.font else "Helvetica"
    return (
        family
        + ("-" if edit.bold or edit.italic else "")
        + ("Bold" if edit.bold else "")
        + ("Oblique" if edit.italic else "")
    )


@dataclass
class SourceFont:
    key: str
    font: Font
    codes: dict[str, bytes]

    def encode(self, text: str) -> bytes:
        try:
            return b"".join(self.codes[char] for char in text)
        except KeyError as exc:
            raise LayoutError(
                "The original PDF font does not include one of these characters. "
                "Use a Joblyst template to add this character."
            ) from exc

    def width(self, text: str, size: float) -> float:
        return (
            self.font.get_text_width(self.font.decode(self.encode(text))) * size / 1000
        )


def _original_font(page: Any, index: int) -> SourceFont | None:
    # Match the actual Tf resource: same-family subsets can encode different glyphs.
    stream = ContentStream(page.get_contents(), page.pdf, forced_encoding="bytes")
    key = None
    count = 0
    stack: list[Any] = []
    for args, op in stream.operations:
        if op == b"q":
            stack.append(key)
        elif op == b"Q":
            key = stack.pop()
        elif op == b"Tf":
            key = args[0]
        elif op in {b"Tj", b"TJ", b"'", b'"'}:
            strings = args[0] if op == b"TJ" else [args[-1]]
            if not any(isinstance(v, (bytes, str)) and v for v in strings):
                continue
            if count == index:
                if key is None:
                    return None
                font = Font.from_font_resource(page["/Resources"]["/Font"][key])
                if not font.interpretable:
                    return None
                codes: dict[str, bytes] = {}
                if isinstance(font.encoding, dict):
                    for code in range(256):
                        decoded = font.get_unicode_characters(chr(code))
                        if len(decoded) == 1 and len(decoded[0]) == 1:
                            codes.setdefault(decoded[0], bytes([code]))
                else:
                    for code, char in font.character_map.items():
                        if (
                            isinstance(code, str)
                            and isinstance(char, str)
                            and len(char) == 1
                        ):
                            codes.setdefault(
                                char, code.encode(font.encoding, "surrogatepass")
                            )
                return SourceFont(str(key), font, codes)
            count += 1
    return None


def _fit(
    group: list[Line], edit: Edit, source: SourceFont | None = None
) -> tuple[float, list[str]] | None:
    font = _font(group[0], edit)
    # Preserve the embedded font and its character codes for text-only edits.
    if any(ord(c) < 32 and c not in "\n\t\r" for c in edit.text):
        raise LayoutError("Remove unsupported control characters.")
    if source:
        source.encode(edit.text.replace("\n", "").replace("\t", "").replace("\r", ""))
    else:
        try:
            edit.text.encode("cp1252")
        except UnicodeEncodeError as exc:
            raise LayoutError(
                "Unsupported character. Use a template for Unicode text."
            ) from exc

    def measure(text: str, size: float) -> float:
        return source.width(text, size) if source else stringWidth(text, font, size)

    size = min(edit.size, group[0].size * 1.05)
    while size >= max(4, edit.size * 0.8) - 0.001:
        rows: list[str] = []
        for paragraph in edit.text.split("\n"):
            rows.append("")
            for word in paragraph.split():
                if len(rows) > len(group):
                    break
                candidate = (rows[-1] + " " + word).strip()
                row = group[len(rows) - 1]
                if measure(candidate, size) > row.right - row.x + 1:
                    if not rows[-1]:
                        rows.extend([""] * len(group))
                        break
                    rows.append(word)
                else:
                    rows[-1] = candidate
        if len(rows) <= len(group) and all(
            measure(s, size) <= r.right - r.x + 1
            for r, s in zip(group, rows, strict=False)
        ):
            return size, rows
        size -= 0.25
    return None


@dataclass
class Replacement:
    text: str
    font: str
    size: float
    x: float
    y: float
    color: str
    source: SourceFont | None = None

    def commands(self, fonts: DictionaryObject, matrix: Transformation) -> list[Any]:
        # Use a private font name. Embedded subsets can share the same family
        # while encoding completely different characters for each glyph ID.
        if self.source:
            key = NameObject(self.source.key)
            encoded = self.source.encode(self.text)
        else:
            key = NameObject("/Joblyst" + self.font)
            while key in fonts:
                key = NameObject(key + "X")
            fonts[key] = DictionaryObject(
                {
                    NameObject("/Type"): NameObject("/Font"),
                    NameObject("/Subtype"): NameObject("/Type1"),
                    NameObject("/BaseFont"): NameObject("/" + self.font),
                    NameObject("/Encoding"): NameObject("/WinAnsiEncoding"),
                }
            )
            encoded = self.text.encode("cp1252")
        a, b, c, d, e, f = matrix.ctm
        det = a * d - b * c
        if abs(det) < 1e-10:
            raise LayoutError("Cannot safely position text in this document.")
        # Undo the page's graphics transform before drawing in page coordinates.
        inverse = (d, -b, -c, a, c * f - d * e, b * e - a * f)
        zero = NumberObject(0)
        return [
            ([], b"q"),
            ([FloatObject(x / det) for x in inverse], b"cm"),
            ([FloatObject(v / 255) for v in bytes.fromhex(self.color[1:])], b"rg"),
            ([], b"BT"),
            ([zero], b"Tc"),
            ([zero], b"Tw"),
            ([NumberObject(100)], b"Tz"),
            ([zero], b"Ts"),
            ([zero], b"Tr"),
            ([key, FloatObject(self.size)], b"Tf"),
            ([FloatObject(self.x), FloatObject(self.y)], b"Td"),
            ([ByteStringObject(encoded)], b"Tj"),
            ([], b"ET"),
            ([], b"Q"),
        ]


def _patch(page: Any, changes: dict[int, Replacement | None], expected: int) -> None:
    resources = DictionaryObject(page["/Resources"])
    source_fonts = resources["/Font"]
    if not isinstance(source_fonts, DictionaryObject):
        raise LayoutError("The PDF has invalid font resources.")
    fonts = DictionaryObject(source_fonts)
    resources[NameObject("/Font")] = fonts
    page[NameObject("/Resources")] = resources
    stream = page.get_contents()
    # Read original glyph codes as bytes. Decoding as Unicode and encoding
    # again can corrupt the character maps of untouched subset fonts.
    stream = ContentStream(stream, page.pdf, forced_encoding="bytes")
    result: list[Any] = []
    matrix = Transformation()
    stack: list[Transformation] = []
    count = 0
    start = None
    for args, op in stream.operations:
        if op == b"q":
            stack.append(matrix)
        elif op == b"Q":
            matrix = stack.pop()
        elif op == b"cm":
            a, b, c, d, e, f = map(float, args)
            matrix = Transformation((a, b, c, d, e, f)).transform(matrix)
        elif op == b"BT":
            start = len(result)
        elif op == b"ET":
            start = None
        elif op in {b"Tj", b"TJ", b"'", b'"'}:
            strings = args[0] if op == b"TJ" else [args[-1]]
            if any(isinstance(v, (bytes, str)) and v for v in strings):
                index = count
                count += 1
                if index in changes:
                    if start is None:
                        raise LayoutError("Cannot locate the selected PDF text.")
                    replacement = changes[index]
                    if replacement:
                        commands = replacement.commands(fonts, matrix)
                        result[start:start] = commands
                        start += len(commands)
                    # Preserve implicit line movement and spacing for quote operators.
                    if op == b'"':
                        result.extend([([args[0]], b"Tw"), ([args[1]], b"Tc")])
                    if op in {b"'", b'"'}:
                        result.append(([], b"T*"))
                    continue
        result.append((args, op))
    if count != expected:
        raise LayoutError("Cannot safely match this PDF's text. Use a template.")
    stream.operations = result
    page.replace_contents(stream)


def _verify(
    original: Any, edited: Any, areas: list[tuple[float, float, float, float]]
) -> None:
    # Render both pages with the same engine used by the preview. Only pixels
    # within the individual edited lines may differ, including on other pages
    # with edits when the user previews just one page.
    scale = min(2.0, 1700 / max(original.get_size()))
    before = original.render(scale=scale).to_pil().convert("RGB")
    after = edited.render(scale=scale).to_pil().convert("RGB")
    difference = ImageChops.difference(before, after)
    height = original.get_height()
    for x, y, right, size in areas:
        difference.paste(
            (0, 0, 0),
            (
                int(x * scale) - 3,
                int((height - y - size * 1.1) * scale) - 3,
                int(right * scale) + 4,
                int((height - y + size * 0.4) * scale) + 3,
            ),
        )
    if difference.getbbox():
        raise LayoutError(
            "This edit affected other PDF content. Undo it or use a template."
        )


def _render(data: bytes, index: int) -> str:
    with pdfium.PdfDocument(data) as document:
        page = document[index]
        bitmap = page.render(scale=min(2.0, 1700 / max(page.get_size())))
        output = io.BytesIO()
        bitmap.to_pil().save(output, format="PNG")
        return base64.b64encode(output.getvalue()).decode()


def _process(
    data: bytes, edits: dict[str, Edit], index: int, export: bool
) -> Preview | bytes:
    blocks: list[Block] = []
    overflow: list[str] = []
    writer: PdfWriter | None = None
    masks: dict[int, list[tuple[float, float, float, float]]] = {}
    with pdfium.PdfDocument(data) as document:
        count = len(document)
        if count > 10 or not 0 <= index < count:
            raise LayoutError("Original editing supports up to ten pages.")
        width, height = document[index].get_size()
        for number in range(count):
            page = document[number]
            w, h = page.get_size()
            if (
                page.get_rotation()
                or not (50 < w <= 2500 and 50 < h <= 2500)
                or any(abs(v) > 0.1 for v in page.get_bbox()[:2])
            ):
                raise LayoutError(
                    "Unsupported page geometry. Choose a Joblyst template."
                )
            changes: dict[int, Replacement | None] = {}
            lines, expected = _lines(page)
            for n, group in enumerate(_groups(lines)):
                first = group[0]
                left = min(line.x for line in group)
                block = Block(
                    id=f"{number}-{n}",
                    page=number,
                    left=left,
                    top=h - first.y - first.size * 0.84,
                    width=max(line.right for line in group) - left,
                    height=first.y - group[-1].y + first.size * 1.06,
                    original=Edit(
                        text=" ".join(line.text for line in group),
                        size=round(first.size, 2),
                        bold=first.bold,
                        italic="italic" in first.font or "oblique" in first.font,
                        color=first.color,
                    ),
                )
                blocks.append(block)
                edit = edits.get(block.id)
                if not edit or edit == block.original:
                    continue
                source = None
                if (
                    edit.bold == block.original.bold
                    and edit.italic == block.original.italic
                ):
                    if writer is None:
                        writer = PdfWriter(clone_from=io.BytesIO(data))
                    source = _original_font(writer.pages[number], min(first.objects))
                    if source is None:
                        raise LayoutError(
                            "Cannot preserve this PDF font. Use a Joblyst template."
                        )
                fitted = _fit(group, edit, source)
                if fitted is None:
                    overflow.append(block.id)
                    continue
                size, rows = fitted
                block.fitted = size
                font = _font(first, edit)
                for pos, line in enumerate(group):
                    masks.setdefault(number, []).append(
                        (line.x, line.y, line.right, line.size)
                    )
                    for idx in line.objects:
                        changes[idx] = None
                    if pos >= len(rows) or not rows[pos]:
                        continue
                    value = rows[pos]
                    slack = (
                        line.right
                        - line.x
                        - (
                            source.width(value, size)
                            if source
                            else stringWidth(value, font, size)
                        )
                    )
                    x = (
                        line.x
                        + slack * {"left": 0, "center": 0.5, "right": 1}[edit.align]
                    )
                    changes[min(line.objects)] = Replacement(
                        value, font, size, x, line.y, edit.color, source
                    )
            if changes:
                if writer is None:
                    writer = PdfWriter(clone_from=io.BytesIO(data))
                _patch(writer.pages[number], changes, expected)
        if not blocks or set(edits) - {block.id for block in blocks}:
            raise LayoutError("No matching editable text. Try the template editor.")
        if writer is not None:
            buffer = io.BytesIO()
            writer.write(buffer)
            data = buffer.getvalue()
            with pdfium.PdfDocument(data) as updated:
                for number, areas in masks.items():
                    _verify(document[number], updated[number], areas)
    if export:
        if overflow:
            raise LayoutError("Shorten the highlighted text before exporting.")
        return data
    return Preview(
        blocks=blocks,
        pages=count,
        width=width,
        height=height,
        image=_render(data, index),
        overflow=overflow,
    )


def process_pdf(
    data: bytes, edits: dict[str, Edit], index: int, export: bool = False
) -> Preview | bytes:
    if len(data) > 5 * 1024 * 1024 or not data.startswith(b"%PDF"):
        raise LayoutError("Choose a PDF up to 5 MB.")
    with _pdf_lock:
        return _process(data, edits, index, export)
