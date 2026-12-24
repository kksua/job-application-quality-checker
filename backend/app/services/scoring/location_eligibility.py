"Conservative local geography matching, independent of work authorisation."

from typing import Literal

from app.schemas.location import LocationEligibilityResult, Place
from app.services.scoring.geo_data import contains_phrase as contains_phrase
from app.services.scoring.geo_data import extract_locations as extract_locations
from app.services.scoring.geo_data import extract_places
from app.services.scoring.geo_data import normalize_text as normalize_text
from app.services.scoring.location_context import (
    candidate_current_locations,
    job_work_locations,
)
from app.services.scoring.location_signals import (
    assess_authorization,
    assess_relocation,
    assess_remote,
)
from app.services.scoring.location_signals import (
    extract_work_modes as extract_work_modes,
)

LocationStatus = Literal["same_city", "same_region", "different_location", "unknown"]


def compare_places(candidate: Place, job: Place) -> LocationStatus:
    if candidate.city and job.city and candidate.city == job.city:
        return "same_city"
    if candidate.region and job.region and candidate.region == job.region:
        return "same_region"
    if candidate.country and job.country and candidate.country != job.country:
        return "different_location"
    if candidate.region and job.region and candidate.region != job.region:
        return "different_location"
    # Sharing a country alone cannot establish a city or regional match.
    return "unknown"


def detect_work_authorization(text: str) -> bool | None:
    status = assess_authorization(text, "").candidate_status
    if status == "stated_authorized":
        return True
    if status == "stated_not_authorized":
        return False
    return None


def detect_sponsorship_requirement(text: str) -> bool | None:
    return assess_authorization(text, "").candidate_requires_sponsorship


def job_requires_existing_authorization(text: str) -> bool:
    return assess_authorization("", text).job_requires_existing_authorization


def calculate_location_score(
    candidate_locations: set[str],
    job_locations: set[str],
    candidate_work_modes: set[str],
    job_work_modes: set[str],
    candidate_has_work_authorization: bool | None,
    job_requires_authorization: bool,
    candidate_requires_sponsorship: bool | None,
) -> int | None:
    """Legacy helper: only a confirmed city match earns a geographic score.

    Work modes and authorisation arguments remain for caller compatibility but
    are deliberately not mixed into location scoring. Use the full assessment
    for remote restrictions and evidence provenance.
    """
    candidates = extract_places(" / ".join(candidate_locations))[0]
    jobs = extract_places(" / ".join(job_locations))[0]
    if len(candidates) == 1 and any(
        compare_places(candidates[0], job) == "same_city" for job in jobs
    ):
        return 100
    return None


def analyse_location_eligibility(
    cv_text: str, job_description: str
) -> LocationEligibilityResult:
    candidate = candidate_current_locations(cv_text)
    job = job_work_locations(job_description)
    status: LocationStatus = "unknown"
    matched: Place | None = None
    if (
        candidate.places
        and job.places
        and not candidate.ambiguous
        and not job.ambiguous
    ):
        comparisons = [
            (compare_places(current, site), site)
            for current in candidate.places
            for site in job.places
        ]
        for preferred in ("same_city", "same_region", "unknown", "different_location"):
            match = next(
                ((state, site) for state, site in comparisons if state == preferred),
                None,
            )
            if match:
                status, matched = match
                break
    remote = assess_remote(job_description, candidate.places)
    relocation = assess_relocation(cv_text, job.places, status == "same_city")
    authorization = assess_authorization(cv_text, job_description)
    candidate_modes = extract_work_modes(candidate.preference_text)
    job_modes = extract_work_modes(job_description)
    mode_conflict = bool(
        candidate_modes and job_modes and not candidate_modes & job_modes
    )
    country_match = None
    if not candidate.ambiguous and candidate.places and job.places:
        candidate_countries = {
            place.country for place in candidate.places if place.country
        }
        job_countries = {place.country for place in job.places if place.country}
        if candidate_countries and job_countries:
            country_match = bool(candidate_countries & job_countries)
    score = 100 if status == "same_city" else None
    # Do not reward an office-city match that violates a remote-only restriction.
    if remote.available and not remote.requires_onsite:
        score = (
            100
            if remote.status == "eligible"
            else 0
            if remote.status == "ineligible"
            else None
        )
    if mode_conflict or candidate.ambiguous or job.ambiguous:
        score = None
    notes = candidate.notes + job.notes
    if status == "same_region":
        notes.append(
            "The administrative region matches; commuting suitability is unknown."
        )
    elif status == "different_location":
        notes.append(
            "Locations differ; relocation or attendance needs "
            "confirmation. No distance or zero score is inferred."
        )
    if score is None:
        notes.append(
            "Location is not scored without confirmed compatibility; "
            "other score weights are renormalised."
        )
    return LocationEligibilityResult(
        status=status,
        score=score,
        candidate_locations=[place.key for place in candidate.places],
        job_locations=[place.key for place in job.places],
        candidate_current_locations=candidate.places,
        job_work_locations=job.places,
        matched_job_location=matched,
        candidate_location_ambiguous=candidate.ambiguous,
        current_location_source=candidate.source,
        country_match=country_match,
        candidate_work_modes=sorted(candidate_modes),
        job_work_modes=sorted(job_modes),
        work_mode_conflict=mode_conflict,
        remote=remote,
        relocation=relocation,
        work_authorization=authorization,
        evidence=candidate.evidence + job.evidence,
        notes=notes,
        candidate_has_work_authorization=detect_work_authorization(cv_text),
        candidate_requires_sponsorship=authorization.candidate_requires_sponsorship,
        job_requires_existing_authorization=authorization.job_requires_existing_authorization,
    )
