"Local geography matches must never imply commuting or work permission."

import pytest
from app.services.scoring.geo_data import extract_locations
from app.services.scoring.location_eligibility import (
    analyse_location_eligibility as assess,
)
from app.services.scoring.location_eligibility import (
    calculate_location_score,
    detect_work_authorization,
    extract_work_modes,
    job_requires_existing_authorization,
)


@pytest.mark.parametrize(
    "candidate,job",
    [
        ("Paris", "Paris, France"),
        ("  PARIS , fr  ", "paris"),
        ("Saint-Étienne", "St Etienne, France"),
        ("Nîmes", "nimes"),
        ("Londres", "London, UK"),
    ],
)
def test_normalized_city_match(candidate, job):
    result = assess(f"Alex Martin\nDeveloper\n{candidate}", f"Job location: {job}")
    assert result.status == "same_city"
    assert result.score == 100
    assert result.work_authorization.candidate_status == "unknown"


@pytest.mark.parametrize(
    "candidate,job,status",
    [
        ("Versailles", "Paris", "same_region"),
        ("Île-de-France", "Paris", "same_region"),
        ("Lyon", "Paris", "different_location"),
        ("Berlin", "Paris", "different_location"),
        ("France", "Paris", "unknown"),
        ("France", "France", "unknown"),
        ("Unknown town", "Paris", "unknown"),
        ("Paris, USA", "Paris", "unknown"),
        ("Saint-Denis", "Paris", "unknown"),
    ],
)
def test_region_and_unconfirmed_compatibility_not_scored(candidate, job, status):
    result = assess(f"Alex Martin\n{candidate}", f"Location: {job}")
    assert result.status == status
    assert result.score is None


def test_only_header_city_not_employment_education_or_projects():
    result = assess(
        "Alex Martin\nParis, France\nSUMMARY\nDeveloper.\n"
        "PROFESSIONAL EXPERIENCE\nEmployer in Lyon, France\n"
        "Based in Berlin, Germany\nEDUCATION\nRouen, France\n"
        "PROJECTS\nBuilt a travel guide to London.",
        "The position is based in Paris with a hybrid working model.",
    )
    assert result.candidate_locations == ["paris"]
    assert result.job_locations == ["paris"]
    assert result.status == "same_city"


def test_past_locations_alone_are_unknown():
    result = assess(
        "Alex Martin\nEXPERIENCE\nParis, France\nEDUCATION\nLyon, France",
        "Location: Paris",
    )
    assert result.status == "unknown"
    assert result.candidate_locations == []


def test_current_residence_overrides_stale_header():
    result = assess(
        "Alex Martin\nParis, France\nSUMMARY\nCurrently living in Lyon, France.",
        "Location: Lyon",
    )
    assert result.candidate_locations == ["lyon"]
    assert result.current_location_source == "residence"
    assert result.status == "same_city"


def test_explicit_residence_in_contact_and_former_locations():
    result = assess(
        (
            "CONTACT DETAILS\nCurrent location: Rouen, France;"
            " previously based in Berlin.\nEXPERIENCE\nParis"
        ),
        "Location: Rouen",
    )
    assert result.candidate_locations == ["rouen"]
    assert result.status == "same_city"


def test_street_named_after_city_does_not_create_two_residences():
    result = assess("Alex Martin\n12 rue de Paris, Lyon, France", "Location: Lyon")
    assert result.candidate_locations == ["lyon"]


@pytest.mark.parametrize(
    "text",
    [
        "Nice engineer with experience in testing.",
        "French citizen; graduated from a university in Paris.",
        "alex@paris.fr\nhttps://example.com/lyon",
        "Previously based in Paris, France.",
    ],
)
def test_no_residence_inferred_from_ordinary_words_links_or_nationality(text):
    assert assess(text, "Location: Paris").candidate_locations == []


def test_multiple_possible_residences_do_not_cherry_pick():
    result = assess("Alex Martin\nParis / Lyon, France", "Location: Paris")
    assert result.candidate_location_ambiguous
    assert result.status == "unknown"
    assert result.score is None


def test_multiple_job_sites_choose_best_match():
    result = assess("Alex Martin\nLyon", "Job location: Paris, Lyon or Berlin")
    assert result.job_locations == ["berlin", "lyon", "paris"]
    assert result.status == "same_city"
    assert result.matched_job_location.city == "lyon"


def test_headquarters_clients_and_school_do_not_become_worksite():
    result = assess(
        "Alex Martin\nLyon",
        (
            "Our company is based in Paris.\nClients in Berlin"
            ".\nThis role is based in Lyon."
        ),
    )
    assert result.job_locations == ["lyon"]


def test_company_headquarters_alone_is_unknown():
    assert (
        assess(
            "Alex Martin\nParis", "Our headquarters are based in Paris."
        ).job_locations
        == []
    )


@pytest.mark.parametrize(
    "residence,jd,remote_status",
    [
        ("Lyon", "Fully remote in France only", "eligible"),
        ("Berlin", "Fully remote in France only", "ineligible"),
        ("Paris", "Remote within the EU", "eligible"),
        ("London", "Remote within the EU", "ineligible"),
        ("London", "Remote within Europe", "eligible"),
        ("Paris", "Remote in Europe excluding France", "ineligible"),
        ("Berlin", "Remote in France or Germany", "eligible"),
        ("Lyon", "Remote within Île-de-France", "ineligible"),
        ("Versailles", "Remote within Île-de-France", "eligible"),
        ("Paris", "Remote", "unknown"),
        ("Paris", "Remote within UTC+1 time zone", "unknown"),
        ("Paris", "Remote worldwide", "eligible"),
        ("Unknown town", "Remote in France only", "unknown"),
        ("Berlin", "Location: Paris or fully remote in Germany", "eligible"),
        ("Berlin", "Fully remote\nMust reside in France", "ineligible"),
    ],
)
def test_remote_geographic_restrictions(residence, jd, remote_status):
    result = assess(f"Alex Martin\n{residence}", jd)
    assert result.remote.status == remote_status
    expected = {"eligible": 100, "ineligible": 0, "unknown": None}[remote_status]
    assert result.score == expected


def test_hybrid_needs_onsite_not_just_country_match():
    result = assess(
        "Alex Martin\nLyon", "Location: Paris\nHybrid, remote work within France."
    )
    assert result.remote.requires_onsite
    assert result.status == "different_location"
    assert result.score is None


def test_remote_not_available():
    result = assess(
        "Alex Martin\nParis", "Location: Paris\nNo remote work, on-site only."
    )
    assert not result.remote.available
    assert result.remote.status == "not_applicable"


@pytest.mark.parametrize(
    "statement,willing,status",
    [
        ("Open to relocate to Paris", True, "possible"),
        ("Willing to relocate", True, "possible"),
        ("Open to relocation in France", True, "possible"),
        ("Moving to Paris", True, "possible"),
        ("Open to relocate to Berlin", True, "target_mismatch"),
        ("Open to relocate except Paris", True, "target_mismatch"),
        ("Not willing to relocate", False, "not_willing"),
        ("Relocation assistance", None, "unknown"),
    ],
)
def test_relocation_keeps_current_residence(statement, willing, status):
    result = assess(f"Alex Martin\nLyon\n{statement}", "Location: Paris")
    assert result.candidate_locations == ["lyon"]
    assert result.status == "different_location"
    assert result.relocation.willing is willing
    assert result.relocation.status == status
    assert result.score is None


@pytest.mark.parametrize(
    "statement,expected",
    [
        ("French citizen", "unknown"),
        ("Nationality: French", "unknown"),
        ("Residence permit", "unknown"),
        ("Valid work permit in France", "stated_authorized"),
        ("Authorised to work in France", "stated_authorized"),
        ("Not authorised to work in France", "stated_not_authorized"),
        ("I require visa sponsorship", "sponsorship_required"),
        ("Previously held a valid work permit in France", "unknown"),
    ],
)
def test_work_authorization_explicit_and_never_part_of_location_score(
    statement, expected
):
    result = assess(
        f"Alex Martin\nParis\n{statement}",
        (
            "Location: Paris\nCandidates must already be autho"
            "rised to work in France. No visa sponsorship."
        ),
    )
    assert result.work_authorization.candidate_status == expected
    assert result.work_authorization.job_requires_existing_authorization
    assert result.work_authorization.job_offers_no_sponsorship
    assert result.score == 100


def test_sponsorship_negative_and_conflicting_claims():
    result = assess(
        "Alex Martin\nParis\nI do not require visa sponsorship", "Location: Paris"
    )
    assert result.candidate_requires_sponsorship is False
    assert result.work_authorization.candidate_status == "unknown"
    result = assess(
        "Authorised to work in France; not authorised to work in Germany",
        "Job location: Berlin",
    )
    assert result.work_authorization.candidate_status == "conflicting_statements"
    assert result.score is None


def test_compatibility_helpers():
    assert extract_locations("Paris, France") == {"paris"}
    assert extract_work_modes("Remote / hybrid / on-site") == {
        "remote",
        "hybrid",
        "onsite",
    }
    assert (
        detect_work_authorization("Candidate holds a valid work permit in France")
        is True
    )
    assert detect_work_authorization("Paris, France; French citizen") is None
    assert job_requires_existing_authorization(
        "Must already be authorized to work in France"
    )
    assert (
        calculate_location_score(
            {"france"}, {"germany"}, set(), set(), True, True, False
        )
        is None
    )
    assert (
        calculate_location_score({"paris"}, {"paris"}, set(), set(), None, False, None)
        == 100
    )


def test_combined_residence_and_relocation_statement():
    result = assess(
        (
            "Alex Martin\nSUMMARY\nCurrently based in Lyon, Fra"
            "nce, open to relocate to Paris."
        ),
        "Location: Paris",
    )
    assert result.candidate_locations == ["lyon"]
    assert result.relocation.targets[0].city == "paris"
    assert result.relocation.status == "possible"


def test_worksite_after_company_location_in_same_paragraph():
    result = assess(
        "Alex Martin\nLyon",
        "Our headquarters are based in Paris. This role is based in Lyon.",
    )
    assert result.job_locations == ["lyon"]


def test_explicit_residence_with_nationality_is_not_nationality_inference():
    result = assess(
        "Alex Martin\nFrench citizen currently based in Berlin.", "Location: Berlin"
    )
    assert result.candidate_locations == ["berlin"]
    assert result.work_authorization.candidate_status == "unknown"


@pytest.mark.parametrize(
    "job", ["Remote in France or Berlin", "Remote in France or Paris"]
)
def test_remote_alternatives_preserve_broad_country_permission(job):
    result = assess("Alex Martin\nLyon, France", job)
    assert result.remote.status == "eligible"
    assert result.score == 100


def test_different_country_and_city_are_valid_alternative_job_sites():
    result = assess("Alex Martin\nParis", "Location: Canada or Paris")
    assert result.job_locations == ["canada", "paris"]
    assert result.status == "same_city"


def test_remote_is_not_available_is_negated():
    result = assess("Alex Martin\nLyon", "Location: Paris. Remote is not available.")
    assert not result.remote.available
    assert result.score is None


def test_former_residence_before_explicit_current_residence():
    result = assess(
        "Previously based in Berlin, currently living in Paris, France.",
        "Location: Paris",
    )
    assert result.candidate_locations == ["paris"]
    assert result.status == "same_city"
