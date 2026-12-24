"""Deterministic CV writing checks shared by live review and full analysis."""

from app.schemas.analysis import (
    AtsIssueResponse,
    BulletEvidenceResponse,
    BulletIssueResponse,
    CvReviewResponse,
    QuantifiedEvidenceResponse,
)
from app.schemas.repetition import RepetitionRules
from app.services.ats_analyser import analyse_ats_readiness, has_phone_number
from app.services.bullet_analyser import analyse_cv_bullets, extract_bullets
from app.services.quantification import classify_quantification, quantified_evidence
from app.services.repetition_analyser import analyse_repetition, canonical, term_pattern
from app.services.text_quality_analyser import find_vague_phrases


def review_cv_text(
    cv_text: str, repetition_rules: RepetitionRules | None = None
) -> CvReviewResponse:
    rules = repetition_rules or RepetitionRules()
    repetition_warnings = analyse_repetition(cv_text, rules)
    generic_terms = {canonical(phrase) for phrase in rules.generic_phrases}
    reviewed_passages = [p for warning in repetition_warnings for p in warning.passages]
    vague_phrases = [
        phrase
        for phrase in find_vague_phrases(cv_text)
        if canonical(phrase) not in generic_terms
        and not any(term_pattern(phrase).search(p.text) for p in reviewed_passages)
    ]
    generic_passages = {
        canonical(p.text)
        for warning in repetition_warnings
        if warning.kind == "generic_phrase"
        for p in warning.passages
    }
    bullet_issues = []
    for result in analyse_cv_bullets(cv_text):
        issues = []
        for issue in result["issues"]:
            if issue.startswith("Bullet contains vague wording:"):
                phrases = [
                    phrase.strip()
                    for phrase in issue.split(":", 1)[1].split(",")
                    if canonical(phrase.strip()) not in generic_terms
                ]
                if phrases:
                    issues.append(
                        "Bullet contains vague wording: " + ", ".join(phrases)
                    )
            elif not (
                issue == "Bullet does not start with a strong action verb"
                and canonical(result["bullet"]) in generic_passages
            ):
                issues.append(issue)
        if issues:
            bullet_issues.append(
                BulletIssueResponse(bullet=result["bullet"], issues=issues)
            )

    ats_score, ats_issues_raw, ats_passed_checks = analyse_ats_readiness(cv_text)

    ats_issues = [AtsIssueResponse(**issue) for issue in ats_issues_raw]
    contact_issues = (
        []
        if has_phone_number(cv_text)
        else [
            AtsIssueResponse(
                category="phone",
                severity="low",
                message="Phone number not provided (optional).",
            )
        ]
    )
    bullet_evidence = [
        BulletEvidenceResponse(
            bullet=bullet,
            quantification=classify_quantification(bullet),
            evidence=[
                QuantifiedEvidenceResponse(**item)
                for item in quantified_evidence(bullet)
            ],
        )
        for bullet in extract_bullets(cv_text)
    ]

    return CvReviewResponse(
        vague_phrases=vague_phrases,
        repeated_words={},
        repetition_warnings=repetition_warnings,
        bullet_issues=bullet_issues,
        bullet_evidence=bullet_evidence,
        ats_readiness_score=ats_score,
        ats_issues=ats_issues,
        contact_issues=contact_issues,
        ats_passed_checks=ats_passed_checks,
    )
