# Context-aware repetition review

Repetition is a writing review. It does not contribute to `match_score`, its
breakdown, or the ATS readiness score. No repetition suggestion automatically
edits or deletes CV content, and these checks make no AI requests.

## Default rules

| Check | Starting rule | Meaning |
| --- | --- | --- |
| Technologies, tools, certifications and job titles | No whole-CV frequency limit | Reusing React in summary, skills, experience and projects is legitimate. |
| Keyword stuffing | At least 3 occurrences of a recognised term inside one sentence, occupying at least 15% of its words | Review redundant labels within that sentence. Preserve precise technical terms. |
| Common words | No standalone frequency warnings | Includes words such as “and”, “with” and “development”. |
| Bullet-opening verbs | 3 openings in one identified experience entry, or 4 across the CV | Optional variety, only where the new verb accurately describes the contribution. |
| Generic phrases | 3 occurrences | Ask what the candidate personally did. Do not assume implementation, leadership or results. |
| Identical sentences/bullets | 2 occurrences | Possible duplication, even across roles. Keep both when similar work is legitimate. |

Recognised terms include existing skill and role aliases, terms in skills and
certifications sections, and configured additions. Matching ignores case and
normalises whitespace. Stuffing is checked within sentences, not from a term's
total frequency across distinct sentences or sections.

Source passages include text, section, source line range and entry header when
available. Entry detection uses headings and bullet/metadata boundaries. When an
entry cannot be identified, the analyser uses the global verb threshold rather
than claiming a local entry-level warning. This is a conservative heuristic, not
a semantic judgment that similar passages necessarily describe the same work.

Duplicate passages take priority over stylistic warnings about the same copy.
Whole duplicated bullets/paragraphs suppress nested duplicate-sentence alerts.
Generic phrase repetition is not also counted as a vague-wording warning.
Different issues, such as a bullet lacking an outcome, can still coexist.

## Configuration

Defaults are defined in `backend/app/schemas/repetition.py`. Text analysis accepts
an optional validated `repetition_rules` object. For example:

```json
{
  "cv_text": "Your complete CV text…",
  "job_description": "The complete target job description…",
  "repetition_rules": {
    "entry_verb_minimum": 3,
    "cv_verb_minimum": 4,
    "phrase_minimum": 3,
    "duplicate_minimum": 2,
    "stuffing_minimum": 3,
    "stuffing_min_share": 0.15,
    "additional_technical_terms": ["WidgetPro"],
    "additional_common_words": ["delivery"],
    "additional_action_verbs": ["orchestrated"],
    "generic_phrases": ["responsible for", "worked on"]
  }
}
```

PDF analysis accepts the same object encoded as JSON in the optional
`repetition_rules` multipart form field. Invalid or unknown settings return 422.
`enabled: false` disables repetition checks. Configuration is per request; the
current UI uses the defaults. No extra production environment variables or
database migration is required.

## Response and UI

`repetition_warnings` distinguishes `optional_wording` from
`possible_duplication`. Every warning includes its term, count, source passages,
explanation and contribution-preserving suggestion. It never supplies invented
metrics or silently replaces a technical term.

The legacy `repeated_words` response field remains an empty object for client
compatibility. The UI does not revive old frequency-only warnings from saved
analyses; it asks for a re-run if contextual results are absent. New results save
with the existing CV snapshot JSON.

The API retains reasoning and source passages for every warning. Workspace cards
show the issue and count without source passages or explanatory paragraphs.
“What to fix next” Review buttons navigate to the matching suggestion group and
highlight all CV locations associated with the selected card, just like its
individual highlight icon. The
highlight action targets only its affected passages, so other legitimate mentions
of a technical term remain unmarked. Existing AI editing still requires consent
and user acceptance.
