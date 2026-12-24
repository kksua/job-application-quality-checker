# Local location assessment

`backend/app/services/scoring/location_eligibility.py` combines local extraction
and matching. It uses no APIs, coordinates, distances or AI. Both text and PDF
analysis return `location_assessment`, in addition to the existing score field.
The interface is unchanged.

## Sources and normalisation

`location_context.py` identifies the CV header/contact block and explicit present
residence statements. Past employment, projects and education are not current
residence evidence. A clear present residence statement takes precedence over a
stale header. Conflicting or multiple current cities remain unknown. Relocation
targets, nationality, work permits, email domains and URLs are not addresses.

JD work sites come from location fields, statements about where the role is based,
or a location-only header. Company headquarters and customer locations are not
work-site evidence. Multiple explicit job sites are supported; the most specific
confirmed match is reported.

`geo_data.py` normalises case, whitespace, accents, dashes and common aliases.
Its intentionally small registry starts with metropolitan French administrative
regions and cities, plus a few foreign cities/countries. Add city aliases to
`CITIES` and region/country aliases to `REGIONS` / `COUNTRY_ALIASES` to extend it.
Each city row declares its region and country. Add corresponding unit tests.
Ambiguous names such as Saint-Denis and unrecognised locations are not guessed.
The EU/EEA/Europe country sets cover the known countries in this local registry.

## Result statuses

- `same_city`: same canonical city.
- `same_region`: same known administrative region, without claiming a commute is
  practical or a city match exists.
- `different_location`: known regions or countries differ across the applicable
  sites, without an invented distance or automatic rejection.
- `unknown`: missing, conflicting, unsupported or insufficiently specific data.
  A shared country alone does not establish a shared city/region.

The result includes structured places, source passages, provenance, country
comparison and notes. A remote job can be geographically eligible while the
city-match status remains unknown or different; these are distinct findings.

## Remote, relocation and work authorisation

`location_signals.py` reports remote eligibility separately. It supports explicit
country, region, city, EU/EEA/Europe, worldwide allowances, alternatives and
exclusions. “Remote” alone does not mean worldwide. Time-zone constraints remain
unknown rather than being converted to inferred offsets. Hybrid/on-site work
still needs attendance assessment. Unmapped locations cannot establish remote
compatibility. Multiple contradictory requirements need confirmation.

Explicit willingness to relocate is recorded with targets/exclusions. It does
not change the candidate's current city or prove that relocation has happened.

Work authorisation is separate metadata based only on explicit statements, with
stated country scopes and sponsorship needs. These statements are unverified.
Residence, nationality and citizenship never establish permission to work; a
statement concerning one country never confirms permission in another country.
The legacy authorisation fields are retained for service compatibility and are
never included in geography scoring.

## Conservative score compatibility

The existing location criterion keeps its 5% configured weight:

- 100 for a confirmed city match, or an explicitly permitted fully remote location.
- 0 only for a confirmed explicit fully remote geographic restriction violation.
- `null` for ordinary different cities, regional-only matches, missing information,
  ambiguity, unresolved remote geography or conflicting stated work modes.

Unknown criteria are omitted and the existing scoring service renormalises the
remaining weights. No arbitrary regional or distance-based score is introduced.
Writing-quality advice remains separate.

## Validation

`backend/tests/unit/test_location_eligibility.py` covers normalisation, source
scoping, ambiguity, aliases, alternative locations, remote restrictions,
relocation and authorisation independence. Integration tests in
`backend/tests/integration/test_location_assessment.py` verify the text/PDF API
metadata and the supplied junior full-stack CV/JD regression.
