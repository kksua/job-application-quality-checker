"Local geographic assessment, explicitly separate from work authorisation."

from typing import Literal

from pydantic import BaseModel, Field


class Place(BaseModel):
    key: str
    label: str
    city: str | None = None
    region: str | None = None
    country: str | None = None
    group: Literal["europe", "eu", "eea"] | None = None


class LocationEvidence(BaseModel):
    text: str
    source: Literal[
        "header", "residence", "job", "remote", "relocation", "authorization"
    ]


class RemoteAssessment(BaseModel):
    available: bool = False
    requires_onsite: bool = False
    unrestricted: bool = False
    status: Literal["eligible", "ineligible", "unknown", "not_applicable"] = (
        "not_applicable"
    )
    allowed_locations: list[Place] = Field(default_factory=list)
    excluded_locations: list[Place] = Field(default_factory=list)
    evidence: list[LocationEvidence] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


class RelocationAssessment(BaseModel):
    willing: bool | None = None
    targets: list[Place] = Field(default_factory=list)
    excluded_targets: list[Place] = Field(default_factory=list)
    status: Literal[
        "not_needed", "possible", "not_willing", "target_mismatch", "unknown"
    ] = "unknown"
    evidence: list[LocationEvidence] = Field(default_factory=list)


class WorkAuthorizationAssessment(BaseModel):
    candidate_status: Literal[
        "stated_authorized",
        "stated_not_authorized",
        "sponsorship_required",
        "conflicting_statements",
        "unknown",
    ] = "unknown"
    candidate_country_scopes: list[str] = Field(default_factory=list)
    candidate_requires_sponsorship: bool | None = None
    job_requires_existing_authorization: bool = False
    job_offers_no_sponsorship: bool = False
    evidence: list[LocationEvidence] = Field(default_factory=list)
    notes: list[str] = Field(
        default_factory=lambda: [
            (
                "Only explicit statements are recorded; authorisation is "
                "not verified or inferred from residence or nationality."
            )
        ]
    )


class LocationEligibilityResult(BaseModel):
    status: Literal["same_city", "same_region", "different_location", "unknown"]
    score: int | None
    candidate_locations: list[str]
    job_locations: list[str]
    candidate_current_locations: list[Place]
    job_work_locations: list[Place]
    matched_job_location: Place | None = None
    candidate_location_ambiguous: bool = False
    current_location_source: Literal["header", "residence", "unknown"] = "unknown"
    country_match: bool | None = None
    candidate_work_modes: list[str]
    job_work_modes: list[str]
    work_mode_conflict: bool = False
    remote: RemoteAssessment
    relocation: RelocationAssessment
    work_authorization: WorkAuthorizationAssessment
    evidence: list[LocationEvidence] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)
    # Compatibility fields; never used in geography scoring.
    candidate_has_work_authorization: bool | None = None
    job_requires_existing_authorization: bool = False
    candidate_requires_sponsorship: bool | None = None
