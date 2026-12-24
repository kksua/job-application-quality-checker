"Scope geographic mentions to current residence and the JD's work sites."

import re
from dataclasses import dataclass, field
from typing import Literal

from app.schemas.location import LocationEvidence, Place
from app.services.cv_parser import detect_section
from app.services.scoring.geo_data import (
    CITIES,
    COUNTRY_ALIASES,
    REGIONS,
    extract_options,
    extract_places,
    normalize_text,
)

RESIDENCE = re.compile(
    (
        r"\b(?:(?:current|home) (?:location|residence|address)\s*:|"
        "(?:currently )?(?:based|living|residing|resident|located|"
        r"live|lives) (?:in|at)\s+|(?:base|basee|domicilie|"
        r"domiciliee|reside) (?:a|en)\s+|(?:adresse|residence|"
        r"localisation actuelle)\s*:)\s*"
    ),
    re.I,
)
PAST = re.compile(
    (
        r"\b(?:previously|formerly|born|grew up|studied|graduated|"
        r"used to live|was based|worked in)\b"
    ),
    re.I,
)
HISTORY = {"experience", "education", "projects", "awards", "certifications"}
CONTACT_HEADINGS = {
    "contact",
    "contact details",
    "personal details",
    "personal information",
    "coordonnees",
}
RELOCATION_MENTION = re.compile(
    r"\b(?:relocat\w*|moving to|mobilite|demenager)\b", re.I
)
AUTH_MENTION = re.compile(
    (
        r"\b(?:nationality|citizenship|nationalite|citizen|work "
        "permit|work authori[sz]ation|authori[sz]ed to work|visa|"
        r"titre de sejour|residence permit)\b"
    ),
    re.I,
)
JOB_LABEL = re.compile(
    (
        r"\b(?:job location|work location|office location|location|"
        r"lieu|localisation)\s*:\s*"
    ),
    re.I,
)
WORK_SITE = re.compile(
    (
        r"\b(?:(?:(?:this|the) (?:role|position|job) (?:is |will be "
        ")?(?:based |located )?in)|(?:based|located) (?:in|at)|"
        "(?:role|position|job) in|work(?:ing)? (?:in|from|at)|"
        r"(?:on.?site|hybrid) (?:in|at)|poste (?:base )?a)\s+"
    ),
    re.I,
)
BACKGROUND = re.compile(
    (
        r"\b(?:headquarters|head office|hq|company|clients?|"
        r"customers?|founded|universit\w*|college|school)\b"
    ),
    re.I,
)


@dataclass
class ScopedLocations:
    places: list[Place] = field(default_factory=list)
    evidence: list[LocationEvidence] = field(default_factory=list)
    ambiguous: bool = False
    source: Literal["header", "residence", "unknown"] = "unknown"
    notes: list[str] = field(default_factory=list)
    preference_text: str = ""


def cv_lines(text: str) -> list[tuple[str, str]]:
    result: list[tuple[str, str]] = []
    section = "header"
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        normalized = normalize_text(line).strip(":")
        heading = "contact" if normalized in CONTACT_HEADINGS else detect_section(line)
        if normalized in {"work history", "employment history", "internships"}:
            heading = "experience"
        if heading:
            section = heading
            continue
        result.append((section, line))
    return result


def clauses(text: str) -> list[str]:
    return [
        part.strip()
        for part in re.split(
            r"[|;\n]|(?<=[.!?])\s+(?=[A-Z])|,?\s+(?=currently\b)", text
        )
        if part.strip()
    ]


def compact_places(places: list[Place]) -> list[Place]:
    unique = {place.key: place for place in places}
    return sorted(
        [
            place
            for place in unique.values()
            if not (
                (
                    not place.city
                    and not place.region
                    and place.country
                    and any(
                        other.city and other.country == place.country
                        for other in unique.values()
                    )
                )
                or (
                    not place.city
                    and place.region
                    and any(
                        other.city and other.region == place.region
                        for other in unique.values()
                    )
                )
            )
        ],
        key=lambda item: item.key,
    )


def _address_candidate(text: str) -> bool:
    # Contact markers or an address/location-only line, not a city named in a
    # headline's school/employer/degree description.
    if re.search(r"@|\+\d|\b(?:address|location|adresse)\s*:", text, re.I):
        return True
    places, conflict = extract_places(text)
    if conflict or not places:
        return False
    residual = normalize_text(text)
    names = [name for _, _, _, aliases in CITIES.values() for name in aliases]
    names += [name for _, aliases in COUNTRY_ALIASES.values() for name in aliases]
    names += [name for _, aliases in REGIONS.values() for name in aliases]
    for name in sorted(names, key=len, reverse=True):
        residual = re.sub(
            rf"(?<!\w){re.escape(normalize_text(name))}(?!\w)", " ", residual
        )
    residual = re.sub(
        (
            r"\b(?:linkedin|github|portfolio|tel|email|contact|remote|"
            r"hybrid|fr)\b|[\d\W_]+"
        ),
        " ",
        residual,
    )
    return not residual.strip()


def candidate_current_locations(cv: str) -> ScopedLocations:
    header: list[Place] = []
    current: list[Place] = []
    header_evidence: list[LocationEvidence] = []
    current_evidence: list[LocationEvidence] = []
    conflict = False
    preferences: list[str] = []
    for section, raw in cv_lines(cv):
        if section in {"header", "contact", "summary"}:
            preferences.append(raw)
        for part in clauses(raw):
            normalized = normalize_text(part)
            residence = RESIDENCE.search(normalized)
            if RELOCATION_MENTION.search(normalized):
                # Preserve a present address before a future relocation preference.
                preference = re.search(
                    (
                        r"\b(?:(?:open|willing|ready|happy|prepared|available|not "
                        r"willing) to |relocating|moving to|relocation|mobilite)\b"
                    ),
                    normalized,
                )
                if (
                    not residence
                    or not preference
                    or preference.start() < residence.end()
                ):
                    continue
                normalized = normalized[: preference.start()]
                residence = RESIDENCE.search(normalized)
            if not residence and AUTH_MENTION.search(normalized):
                continue
            if residence:
                prefix = normalized[: residence.start()]
                explicit_current = bool(
                    re.search(
                        r"\b(?:currently|current|i am|i m|i live)\b",
                        normalized[: residence.end()],
                    )
                )
                if (
                    PAST.search(prefix)
                    or re.search(r"\b(?:not|never)\s*$", prefix)
                    or BACKGROUND.search(prefix)
                ):
                    continue
                if section in HISTORY and not explicit_current:
                    continue
                target = re.split(
                    (
                        r"\b(?:previously|formerly|after|before|studied|graduated|"
                        "worked|born|nationality|citizenship|authorised|authorized|"
                        r"visa)\b"
                    ),
                    normalized[residence.end() :],
                    maxsplit=1,
                )[0]
                places, bad = extract_places(target)
                conflict |= bad
                if places:
                    current.extend(places)
                    current_evidence.append(
                        LocationEvidence(text=part, source="residence")
                    )
                continue
            if section not in {"header", "contact"} or PAST.search(normalized):
                continue
            if re.search(r"\b(?:19|20)\d{2}\s*(?:to|[-–—])", part) or re.search(
                (
                    r"\b(?:degree|university|universite|school|college|graduate "
                    r"of|student at|intern at|formerly)\b"
                ),
                normalized,
            ):
                continue
            # A street named after another town is not a second residence.
            cleaned = re.sub(
                r"\d+\s+(?:rue|avenue|boulevard|road|street|route|chemin)\b[^,;|]*,?",
                " ",
                part,
                flags=re.I,
            )
            if not _address_candidate(cleaned):
                continue
            places, bad = extract_places(cleaned)
            conflict |= bad
            if places:
                header.extend(places)
                header_evidence.append(LocationEvidence(text=part, source="header"))
    chosen = compact_places(current or header)
    notes: list[str] = []
    if (
        current
        and header
        and {place.key for place in compact_places(current)}
        != {place.key for place in compact_places(header)}
    ):
        notes.append(
            "Explicit residence statements take precedence over a less "
            "specific or stale contact header."
        )
    cities = {place.city for place in chosen if place.city}
    countries = {place.country for place in chosen if place.country}
    ambiguous = conflict or len(cities) > 1 or len(countries) > 1
    if ambiguous:
        notes.append(
            "Current residence is conflicting or has multiple possible locations."
        )
    return ScopedLocations(
        places=chosen,
        evidence=current_evidence or header_evidence,
        ambiguous=ambiguous,
        source="residence" if current else "header" if header else "unknown",
        notes=notes,
        preference_text="\n".join(preferences),
    )


def job_work_locations(jd: str) -> ScopedLocations:
    found: list[Place] = []
    fallback: list[Place] = []
    evidence: list[LocationEvidence] = []
    fallback_evidence: list[LocationEvidence] = []
    conflict = False
    in_header = True
    for raw in clauses(jd):
        line = raw.strip()
        normalized = normalize_text(line)
        if re.fullmatch(
            (
                "(?:responsibilities|requirements|qualifications|benefits|"
                r"about (?:us|the company))\s*:?"
            ),
            normalized,
        ):
            in_header = False
        label = JOB_LABEL.search(normalized)
        work = WORK_SITE.search(normalized)
        anchor = label or work
        if anchor is not None:
            start = anchor.end()
            prefix = normalized[: anchor.start()]
            # Company HQ and customers' locations are not work-site instructions.
            if BACKGROUND.search(prefix) and not re.search(
                r"\b(?:this|the) (?:role|position|job)\b", prefix
            ):
                continue
            target = re.split(
                r"\bor\s+(?=(?:fully |100% )?remote\b)", normalized[start:]
            )[0]
            places, bad = extract_options(target)
            conflict |= bad
            if places:
                found.extend(places)
                evidence.append(LocationEvidence(text=line, source="job"))
        elif in_header and line:
            parts = re.split(r"\s+[|–—]\s+", line)
            target = parts[-1]
            if _address_candidate(target) and not AUTH_MENTION.search(
                normalize_text(target)
            ):
                places, bad = extract_places(target)
                conflict |= bad
                fallback.extend(places)
                fallback_evidence.append(LocationEvidence(text=line, source="job"))
    return ScopedLocations(
        places=sorted(
            {place.key: place for place in (found or fallback)}.values(),
            key=lambda place: place.key,
        ),
        evidence=evidence or fallback_evidence,
        ambiguous=conflict,
    )
