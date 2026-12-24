"""Responsibility evidence and relevant professional tenure, separate from style."""

from datetime import date

from app.schemas.experience import ExperienceRelevanceResult, ExperienceRules
from app.services.bullet_analyser import extract_bullets, starts_with_action_verb
from app.services.quantification import classify_quantification
from app.services.scoring.experience_duration import (
    assess_duration,
    merged_months,
    professional_roles,
)
from app.services.scoring.experience_evidence import (
    assess_responsibilities,
    extract_entries,
)


def calculate_responsibility_score(
    cv_signals: set[str], job_signals: set[str]
) -> int | None:
    """Ratio of evidenced task IDs, not generic action verbs."""
    return (
        round(len(cv_signals & job_signals) / len(job_signals) * 100)
        if job_signals
        else None
    )


def calculate_evidence_quality_score(cv_text: str) -> int | None:
    """Informational writing quality; never enters experience or match scoring."""
    bullets = extract_bullets(cv_text)
    if not bullets:
        return None
    action = sum(starts_with_action_verb(bullet) for bullet in bullets) / len(bullets)
    quantified = sum(
        classify_quantification(bullet) != "none" for bullet in bullets
    ) / len(bullets)
    return round((action * 0.6 + quantified * 0.4) * 100)


def analyse_experience_relevance(
    cv_text: str,
    job_description: str,
    rules: ExperienceRules | None = None,
    *,
    as_of: date | None = None,
) -> ExperienceRelevanceResult:
    rules = rules or ExperienceRules()
    as_of = as_of or date.today()
    entries = extract_entries(cv_text)
    responsibilities, relevant = assess_responsibilities(
        job_description,
        entries,
        rules.lexical_overlap_threshold,
        rules.partial_match_credit,
    )
    assessed = [item for item in responsibilities if item.assessable]
    matched = {item.id for item in assessed if item.matched}
    requested = {item.id for item in assessed}
    responsibility_score = (
        round(sum(item.match_score or 0 for item in assessed) / len(assessed))
        if assessed
        else None
    )
    responsibility_coverage = (
        round(len(assessed) / len(responsibilities) * 100, 2) if responsibilities else 0
    )
    roles, intervals = professional_roles(entries, as_of)
    for role in roles:
        role.relevant = role.id in relevant
    durations = assess_duration(job_description, entries, relevant, roles, intervals)
    known_durations = [item for item in durations if item.duration_score is not None]
    duration_score = (
        min(
            item.duration_score
            for item in known_durations
            if item.duration_score is not None
        )
        if known_durations and len(known_durations) == len(durations)
        else None
    )
    duration_coverage = (
        round(sum(item.assessment_coverage for item in durations) / len(durations), 2)
        if durations
        else None
    )
    # Unknown components are omitted and available weights are normalised. The
    # coverage field makes clear when this is not a fully assessed score.
    components: list[tuple[float, float]] = []
    if responsibility_score is not None:
        components.append(
            (responsibility_score, rules.responsibility_weight if durations else 1)
        )
    if durations and duration_score is not None:
        components.append((duration_score, rules.duration_weight))
    weight = sum(value for _, value in components)
    score = (
        round(sum(value * weight for value, weight in components) / weight)
        if weight
        else None
    )
    coverage = (
        responsibility_coverage
        if not durations
        else round(
            responsibility_coverage * rules.responsibility_weight
            + (duration_coverage or 0) * rules.duration_weight,
            2,
        )
    )
    selected = {role.id for role in roles if role.relevant}
    known_intervals = [value for key, value in intervals.items() if key in selected]
    months = (
        merged_months(known_intervals) if known_intervals else (None if selected else 0)
    )
    if len(durations) == 1:
        months = durations[0].relevant_months
    shortfalls = [
        f"{', '.join(item.skills) or 'Relevant professional experience'}: "
        f"{item.relevant_months} of {item.required_months} required months "
        f"demonstrated; shortfall {item.shortfall_months} months."
        for item in durations
        if item.status == "shortfall"
    ]
    unknowns = [
        f"{role.title}: {role.date_note}"
        for role in roles
        if role.relevant and role.months is None
    ]
    unknowns.extend(item.reason for item in responsibilities if item.reason)
    unknowns.extend(
        note for item in durations if item.status == "unknown" for note in item.notes
    )
    return ExperienceRelevanceResult(
        assessed_as_of=as_of.isoformat(),
        score=score,
        responsibility_score=responsibility_score,
        duration_score=duration_score,
        relevant_months=months,
        required_months=durations[0].required_months if len(durations) == 1 else None,
        assessment_coverage=coverage,
        responsibility_coverage=responsibility_coverage,
        duration_coverage=duration_coverage,
        responsibilities=responsibilities,
        duration_requirements=durations,
        professional_roles=roles,
        shortfalls=shortfalls,
        unknowns=unknowns,
        rules=rules,
        job_signals=sorted(requested),
        cv_signals=sorted(matched),
        matched_signals=sorted(matched),
        evidence_quality_score=calculate_evidence_quality_score(cv_text),
    )
