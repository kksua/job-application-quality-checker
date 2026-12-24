"""Preserve document boundaries instead of treating a list as one paragraph."""

import re
from dataclasses import dataclass
from typing import Literal

from app.services.cv_parser import (
    DATE_RANGE_PATTERN,
    LOCATION_PATTERN,
    detect_section,
    is_likely_job_title,
)

BULLET_PATTERN = re.compile(r"^(?:[-*]\s+|[•‣▪]\s*|\d+[.)]\s+)")


@dataclass(frozen=True)
class TextUnit:
    text: str
    kind: Literal["bullet", "paragraph", "metadata", "heading"]
    line: int
    end_line: int
    section: str | None = None


def metadata(line: str, section: str | None) -> bool:
    if section in {"skills", "languages", "certifications"}:
        return True
    if len(line.split()) > 12:
        return False
    if re.search(r"[.!?]$", line):
        return False
    return bool(
        "|" in line
        or "@" in line
        or re.fullmatch(r"(?:https?://|www\.)\S+", line)
        or re.fullmatch(r"[+\d\s()/.-]{8,}", line)
        or LOCATION_PATTERN.fullmatch(line)
        or DATE_RANGE_PATTERN.search(line)
        or is_likely_job_title(line)
        or (len(line.split()) <= 6 and (line.istitle() or line.isupper()))
    )


def segment_cv_text(text: str) -> list[TextUnit]:
    units: list[TextUnit] = []
    section: str | None = None
    current: TextUnit | None = None

    def flush() -> None:
        nonlocal current
        if current:
            units.append(current)
            current = None

    for number, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if not line:
            flush()
            continue
        heading = detect_section(line)
        if heading:
            flush()
            section = heading
            units.append(TextUnit(line, "heading", number, number, section))
            continue
        marker = BULLET_PATTERN.match(line)
        if marker:
            flush()
            current = TextUnit(
                line[marker.end() :].strip(), "bullet", number, number, section
            )
            continue
        if metadata(line, section):
            flush()
            units.append(TextUnit(line, "metadata", number, number, section))
            continue
        if current:
            current = TextUnit(
                f"{current.text} {line}",
                current.kind,
                current.line,
                number,
                current.section,
            )
        else:
            current = TextUnit(line, "paragraph", number, number, section)
    flush()
    return units
