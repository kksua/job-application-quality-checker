"Explicit remote, relocation and authorisation statements; no external lookup."

import re

from app.schemas.location import (
    LocationEvidence,
    Place,
    RelocationAssessment,
    RemoteAssessment,
    WorkAuthorizationAssessment,
)
from app.services.scoring.geo_data import (
    extract_options,
    extract_places,
    match_area,
    normalize_text,
)
from app.services.scoring.location_context import clauses, compact_places, cv_lines


def extract_work_modes(text: str) -> set[str]:
    text = normalize_text(text)
    modes: set[str] = set()
    if re.search(r"\b(?:remote|remotely|teletravail)\b", text) and not re.search(
        (
            r"\b(?:not remote|no remote|remote (?:work )?(?:is )?(?:not "
            r"available|not permitted))\b"
        ),
        text,
    ):
        modes.add("remote")
    if re.search(r"\bhybrid\w*\b", text):
        modes.add("hybrid")
    if re.search(r"\b(?:on site|onsite|office based|presentiel)\b", text):
        modes.add("onsite")
    return modes


def area_allowed(
    candidate: Place, allowed: list[Place], excluded: list[Place]
) -> bool | None:
    exclusions = [match_area(candidate, place) for place in excluded]
    if True in exclusions:
        return False
    matches = [match_area(candidate, place) for place in allowed]
    if not matches or (True not in matches and None in matches):
        return None
    if True not in matches:
        return False
    return None if None in exclusions else True


def assess_remote(jd: str, candidates: list[Place]) -> RemoteAssessment:
    modes = extract_work_modes(jd)
    result = RemoteAssessment(
        available="remote" in modes, requires_onsite=bool(modes & {"hybrid", "onsite"})
    )
    if not result.available:
        return result
    result.status = "unknown"
    lines = jd.splitlines()
    for index, raw in enumerate(lines):
        text = normalize_text(raw)
        if not re.search(r"\b(?:remote|remotely|teletravail)\b", text):
            continue
        # When office and remote are alternatives, use the remote clause's geography.
        text = re.split(r"\bor\s+(?=(?:fully |100% )?remote\b)", text)[-1]
        if re.search(r"\bor\s+(?:fully |100% )?remote\b", normalize_text(raw)):
            result.requires_onsite = False
        result.evidence.append(LocationEvidence(text=raw.strip(), source="remote"))
        result.unrestricted |= bool(
            re.search(r"\b(?:worldwide|anywhere|any country|globally)\b", text)
        )
        # A separate explicit restriction immediately below a remote heading is common.
        if index + 1 < len(lines) and re.search(
            (
                r"\b(?:must (?:be |reside|live)|residen\w*|only|restricted|"
                r"eligible locations)\b"
            ),
            normalize_text(lines[index + 1]),
        ):
            text += " " + normalize_text(lines[index + 1])
            result.evidence.append(
                LocationEvidence(text=lines[index + 1].strip(), source="remote")
            )
        parts = re.split(
            r"\b(?:except|excluding|outside|but not|not in)\b", text, maxsplit=1
        )
        allowed, conflict = extract_options(parts[0])
        if len(parts) > 1:
            result.excluded_locations.extend(extract_places(parts[1])[0])
        result.allowed_locations.extend(allowed)
        if conflict:
            result.notes.append(
                "Conflicting remote geography cannot be resolved locally."
            )
        if re.search(r"\b(?:time ?zone|utc|gmt|cet|cest|est|pst)\b", text):
            result.notes.append(
                "Time-zone restrictions require confirmation; no offsets are inferred."
            )
    result.allowed_locations = list(
        {place.key: place for place in result.allowed_locations}.values()
    )
    result.excluded_locations = compact_places(result.excluded_locations)
    if not candidates or result.notes:
        return result
    # Worldwide is not permission to override an explicit narrower country rule.
    if result.allowed_locations:
        states = [
            area_allowed(candidate, result.allowed_locations, result.excluded_locations)
            for candidate in candidates
        ]
    elif result.unrestricted:
        states = [
            not any(
                match_area(candidate, place) is True
                for place in result.excluded_locations
            )
            for candidate in candidates
        ]
    else:
        result.notes.append(
            "Remote work is mentioned without an explicit geographic allowance."
        )
        return result
    if all(state is True for state in states):
        result.status = "eligible"
    elif all(state is False for state in states):
        result.status = "ineligible"
    return result


def assess_relocation(
    cv: str, jobs: list[Place], same_city: bool
) -> RelocationAssessment:
    result = RelocationAssessment()
    states: set[bool] = set()
    for section, raw in cv_lines(cv):
        if section not in {"header", "contact", "summary"}:
            continue
        for part in clauses(raw):
            text = normalize_text(part)
            if not re.search(r"\b(?:relocat\w*|moving to|mobilite|demenager)\b", text):
                continue
            negative = bool(
                re.search(
                    (
                        r"\b(?:not willing|not open|unwilling|cannot|can t|unable|"
                        r"no relocation|not relocating)\b"
                    ),
                    text,
                )
            )
            positive = bool(
                re.search(
                    (
                        r"\b(?:(?:willing|open|ready|happy|prepared|available) to "
                        r"relocat\w*|open to relocation|relocating to|moving to|"
                        r"willingness to relocate|mobilite\s*:|pret a demenager)\b"
                    ),
                    text,
                )
            )
            if not (negative or positive):
                continue
            states.add(not negative)
            target_text = re.split(
                r"\b(?:relocate|relocation|relocating|moving to|mobilite|demenager)\b",
                text,
                maxsplit=1,
            )[-1]
            parts = re.split(
                r"\b(?:except|excluding|but not|not to)\b", target_text, maxsplit=1
            )
            places = extract_places(parts[0])[0]
            if negative:
                result.excluded_targets.extend(places)
            else:
                result.targets.extend(places)
            if len(parts) > 1:
                result.excluded_targets.extend(extract_places(parts[1])[0])
            result.evidence.append(LocationEvidence(text=part, source="relocation"))
    result.targets = compact_places(result.targets)
    result.excluded_targets = compact_places(result.excluded_targets)
    result.willing = next(iter(states)) if len(states) == 1 else None
    if same_city:
        result.status = "not_needed"
    elif result.willing is False and not result.excluded_targets:
        result.status = "not_willing"
    elif result.willing is True and jobs:
        allowed = [
            area_allowed(job, result.targets, result.excluded_targets) for job in jobs
        ]
        if not result.targets:
            allowed = [
                not any(
                    match_area(job, excluded) is True
                    for excluded in result.excluded_targets
                )
                for job in jobs
            ]
        if True in allowed:
            result.status = "possible"
        elif all(state is False for state in allowed):
            result.status = "target_mismatch"
    return result


def assess_authorization(cv: str, jd: str) -> WorkAuthorizationAssessment:
    result = WorkAuthorizationAssessment()
    claims: set[bool] = set()
    sponsor: set[bool] = set()
    for _, raw in cv_lines(cv):
        for part in clauses(raw):
            text = normalize_text(part)
            if re.search(r"\b(?:previously|formerly|expired|used to)\b", text):
                continue
            negative = bool(
                re.search(
                    (
                        r"\b(?:not authori[sz]ed to work|no (?:valid )?work permit|"
                        r"do not have (?:a )?work permit)\b"
                    ),
                    text,
                )
            )
            positive = bool(
                re.search(
                    (
                        r"\b(?:authori[sz]ed to work|(?:holds? (?:a )?|have (?:a "
                        r")?)?valid work permit|work authori[sz]ation\s*:\s*(?:yes|"
                        r"valid))\b"
                    ),
                    text,
                )
            )
            needs = bool(
                re.search(
                    (
                        r"\b(?:(?:need|needs|require|requires) (?:a )?(?:visa "
                        r")?sponsorship|(?:visa )?sponsorship required)\b"
                    ),
                    text,
                )
            )
            no_needs = bool(
                re.search(
                    (
                        r"\b(?:no (?:visa )?sponsorship (?:needed|required)|(?:do "
                        "not|don t|does not) (?:need|require) (?:visa "
                        r")?sponsorship)\b"
                    ),
                    text,
                )
            )
            if negative or positive:
                claims.add(not negative)
                result.candidate_country_scopes.extend(
                    place.country for place in extract_places(text)[0] if place.country
                )
            if needs or no_needs:
                sponsor.add(not no_needs)
            if negative or positive or needs or no_needs:
                result.evidence.append(
                    LocationEvidence(text=part, source="authorization")
                )
    result.candidate_country_scopes = sorted(set(result.candidate_country_scopes))
    result.candidate_requires_sponsorship = (
        next(iter(sponsor)) if len(sponsor) == 1 else None
    )
    if len(claims) > 1 or len(sponsor) > 1:
        result.candidate_status = "conflicting_statements"
    elif claims:
        result.candidate_status = (
            "stated_authorized" if True in claims else "stated_not_authorized"
        )
    elif result.candidate_requires_sponsorship:
        result.candidate_status = "sponsorship_required"
    for part in clauses(jd):
        text = normalize_text(part)
        required = bool(
            re.search(
                (
                    r"\b(?:(?:must|need to|have to) (?:already )?be "
                    "authori[sz]ed to work|(?:existing |valid )?(?:work "
                    "authori[sz]ation|right to work|work permit) (?:is "
                    r")?required)\b"
                ),
                text,
            )
        )
        no_sponsor = bool(
            re.search(
                (
                    r"\b(?:no (?:visa )?sponsorship|(?:visa )?sponsorship (?:is "
                    r")?not available|unable to sponsor|cannot sponsor)\b"
                ),
                text,
            )
        )
        result.job_requires_existing_authorization |= required
        result.job_offers_no_sponsorship |= no_sponsor
        if required or no_sponsor:
            result.evidence.append(LocationEvidence(text=part, source="authorization"))
    return result
