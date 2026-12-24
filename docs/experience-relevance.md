# Experience relevance

The experience component is implemented in
`backend/app/services/scoring/experience_relevance.py`. It combines contextual
responsibility evidence and, when explicitly requested by the JD, minimum
professional tenure. Writing quality remains informational and never contributes
to this component or to the job-match score.

## Responsibility evidence

The matcher extracts task predicates, their specific objects, and inline technology
constraints. It canonicalises supported synonyms (for example, built/developed/
implemented) but never awards a match for the verb alone. API implementation,
API consumption/integration, frontend work, tests, deployment and other supported
objects remain distinct. Additional domain nouns constrain the match: financial
reports do not match weather reports merely because both involve reporting.

Each matched requirement returns verbatim CV passages and their entry/source:
`professional`, `project`, or `unspecified`. Summary claims and global Skills
lists are not evidence of performing a responsibility. Negated, observed-only
and planned work are not treated as completed hands-on work. Coordinated verbs
may share an explicitly stated object; unrelated clauses do not share technologies.
Repeated duties are deduplicated. Explicit Responsibilities/Duties sections are
kept separate from qualifications, education, skills lists and career-stage text.
Only specific, additional "you will" duties from an introduction are retained;
broad introductory descriptions do not duplicate the detailed list. Wrapped
paragraphs and bullet lines are joined before extracting the duties.

Compound duties are split into their own activities (debugging, code reviews and
performance improvement). Nouns such as deployment/development within a supported
workflow stay attached to their governing verb. Working with PostgreSQL can be
supported by specific PostgreSQL optimisation work. Software testing is distinct
from code review: manual article review does not prove reviewing source code.
Likewise, an API used by a frontend is not automatically an implemented backend API.
Code implementation/testing evidence does not verify adjectives such as "clean"
or "maintainable".

Responsibility relevance is the average per-task credit across assessable duties.
Full contextual matches receive 100, unsupported duties receive 0. Relevant
collaboration with different counterpart groups receives explicit partial credit
(default 50), without claiming the requested groups have been demonstrated.
`match_level`, `match_score` and the supporting passages expose that distinction;
`matched` is reserved for full matches. Partial soft-skill evidence alone does not
grant technical professional tenure. Unsupported duties and generic verbs without specific objects remain
unknown and reduce `responsibility_coverage`. This is a deterministic,
alias-and-context matcher, not unrestricted semantic understanding. It cannot
reliably interpret every domain or every implicit responsibility. Coverage refers
to identified task statements, not a guarantee of understanding the entire JD.

## Professional tenure

- Dated professional entries include internships and alternance/apprenticeships.
  Calendar tenure is counted; hours or school/company days are not converted to
  full-time-equivalent service.
- Relevant intervals are merged before counting completed calendar months, so
  simultaneous jobs are not counted twice. Gaps do not count.
- Personal/academic projects can support responsibility evidence but never add
  professional months, including entries explicitly labelled as personal projects
  inside an Experience section.
- A skill-specific minimum uses only role-local evidence for that skill. A global
  Skills entry, a project, or a different employer's technology cannot grant tenure.
  Explicit dated skill subperiods replace the whole-role interval. An undated
  partial-skill period is unknown rather than credited as the full job duration.
- Otherwise, assigning a technology to a dated role is a proxy for its duration in
  that role; it does not prove continuous use every day. These assumptions are
  included in the assessment notes.
- `Python and React` creates independent requirements for each skill; `Python or
  React` permits either and merges qualifying professional intervals.
- General minimums use relevant responsibilities/role context; a scoped backend
  minimum does not borrow frontend tenure.

Recognised date forms include English month/year, shared-year ranges such as
`March–June 2024`, `MM/YYYY`, `YYYY-MM`, ISO day dates, and Present/Current/Now.
Month-labelled end dates include the named month; exact end days are inclusive.
Present and future-ended contracts count only elapsed time as of
`assessed_as_of`. Future-started roles grant no tenure.

Year-only dates supply a conservative lower bound: for `2022–2024`, the latest
possible start and earliest possible end establish 12 complete months, not an
invented exact 24/36 months. This precision is exposed. A gap against a minimum
remains unknown if the real duration could be greater. Missing, ambiguous,
invalid and reversed dates remain unknown; they are not zero-length jobs.

## Minimums and scoring

A mandatory `2–4 years`, `two to four years`, or `between 2 and 4 years` uses the
lower bound: 24 months. Explicit month minimums and numeric fractions of years
are supported. Preferred/ideal requirements, maximums, dates and degree lengths
do not become minimum professional-experience requirements.

For each minimum:

```
duration_score = min(relevant_months / required_months, 1) * 100
```

All minimums are exposed separately. When there are multiple minima, the lowest
assessed ratio governs the duration component so a satisfied general minimum
cannot conceal a skill-specific shortfall. If a minimum cannot be assessed at all,
the aggregate duration component is unknown. Uncertain extra roles can establish
a known lower-bound duration without establishing a confirmed shortfall.

Defaults:

```
experience_score = round(0.75 * responsibility_relevance + 0.25 * duration_score)
```

Duration ratios retain precision until the final rounding. Without a requested
minimum, responsibility relevance alone is used. Unknown components are omitted,
not scored as zero, and available component weights are normalised. If no component
can be assessed, the experience score is null and the existing overall weighted
scorer omits that criterion.

`assessment_coverage` exposes the configured-weight coverage of responsibilities
and dates. Responsibility coverage is assessable/identified duties. Duration
coverage counts relevant entries with usable date intervals; a year lower bound
can be usable while its precision still prevents confirmation of a shortfall.
No observed professional evidence means zero demonstrated tenure; unclear dates
or unscoped work are unknown instead. `shortfalls` refer to demonstrated evidence,
not a claim to have verified a candidate's actual career history.

## API configuration and output

Both JSON `/api/analysis` and multipart `/api/analysis/pdf` accept optional
`experience_rules`. For multipart, encode the object as JSON in that form field:

```json
{
  "responsibility_weight": 0.75,
  "duration_weight": 0.25,
  "lexical_overlap_threshold": 0.6,
  "partial_match_credit": 0.5
}
```

Weights must be finite, between 0 and 1 and sum to 1. The lexical threshold is
between 0 (exclusive) and 1. Partial credit must be between 0 (inclusive) and
1 (exclusive). Unknown configuration fields are rejected.

The junior full-stack regression fixture retains the supplied experience/project
wording with anonymised contact details. Its 12 assessed duties receive six full
matches and one 50-point collaboration match: 54% experience relevance. Unproven
Python/FastAPI backend API work, REST integration, code review and Git/Docker
workflow work remain unmatched. No minimum duration is invented for "early in
career".

The existing score breakdown is preserved. The additional
`experience_assessment` response includes supporting passages, professional roles,
per-skill requirements, known months, unknown roles/dates, precision notes,
coverage, `shortfall_months`, and `months_not_demonstrated`. A confirmed evidence
shortfall is distinguished from an unresolved gap caused by missing dates.

The live writing-review endpoint does not calculate tenure or change scores. No
frontend or database migration is required for this backend-only change.
