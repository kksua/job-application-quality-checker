# Quantification, paragraphs and contact details

## Quantified evidence

The analysis response includes `bullet_evidence` for each narrative bullet.
`quantification` is `outcome`, `scope` or `none`; `evidence` retains the matched
values and their classification. A bullet may contain both scope and outcome
evidence. Either kind satisfies the quantified-detail check.

Recognised forms include decimal before/after times, percentages and percentage
ranges, customer/component/test/defect/workflow/screen counts, currencies,
multipliers and contextual rates such as “questions from 10 to 4 per month”.
Date-only references, employment-year ranges and software versions are not
treated as quantified results.

“Built 12 components” describes scope. “Reduced latency from 1.8 seconds to
0.6 seconds” describes an outcome. No improvement, responsibility or metric is
invented. When no quantity is found, the optional advice is to consider adding
an outcome or scope detail **if supported**, rather than declaring that the CV
has no impact.

This is a deterministic check of common CV expressions. It does not claim that
every number proves an outcome or that every good contribution needs a number.

## Text boundaries

The bullet and readability analysers share text segmentation. Each marked or
numbered bullet is a separate unit; wrapped lines remain part of that bullet.
Headings, role metadata, and skills/language lists are not merged into prose.
The 80-word paragraph check applies only to actual prose paragraphs, with blank
lines and structural boundaries respected. It does not sum a list's words.

Reanalysis of the visible preview preserves semantic paragraphs and bullet
markers, so rendering a template does not turn a list into a long paragraph.

## Categories and scores

Missing phone numbers appear in `contact_issues` with low severity and optional
wording. They are excluded from `ats_issues`, do not lower ATS readiness, and
appear in a separate Contact details row and suggestion category. Older saved
analyses also have their phone advice moved into this category in the UI; re-run
analysis to refresh their stored scores.

ATS readiness now weights email availability at 25%, recognised sections at 45%,
and prose readability at 30%. Phone availability has no weight.

Job matching uses skills, role/responsibility alignment, qualifications and
location. Action-verb preferences, metric-writing advice, repetition findings,
contact advice and paragraph-length warnings are not fed into the job-match
score. The experience match uses responsibility relevance; the existing evidence
quality diagnostic is informational rather than a score multiplier.

No additional environment variables or Supabase migration is required. New
analysis fields persist in the existing snapshot JSON.

Live editor review uses `POST /api/analysis/review` with the current CV text and
shares the full analysis writing checks. It runs after a 600 ms editing pause,
cancels obsolete requests, caches recent drafts for undo/redo, and updates the
suggestion cards and issue counts. It does not update match scores or the original
comparison baseline. PDF edits are checked only after their preview renders
successfully. **Re-run analysis** refreshes the full main report.
