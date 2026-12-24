import re
from typing import TypedDict

from app.services.quantification import classify_quantification
from app.services.text_units import segment_cv_text


class BulletIssue(TypedDict):
    bullet: str
    issues: list[str]


ACTION_VERBS = {
    "added",
    "configured",
    "fixed",
    "investigated",
    "increased",
    "maintained",
    "resolved",
    "supported",
    "automated",
    "built",
    "created",
    "designed",
    "developed",
    "implemented",
    "improved",
    "integrated",
    "launched",
    "led",
    "managed",
    "mentored",
    "optimized",
    "reduced",
    "refactored",
    "tested",
}


ACTION_VERBS.update(
    {
        # Research and analysis
        "analysed",
        "analyzed",
        "assessed",
        "audited",
        "calculated",
        "collected",
        "compared",
        "conducted",
        "determined",
        "diagnosed",
        "evaluated",
        "examined",
        "extracted",
        "identified",
        "inspected",
        "interpreted",
        "modelled",
        "modeled",
        "researched",
        "reviewed",
        "summarised",
        "summarized",
        "surveyed",
        # Technical work
        "assembled",
        "computed",
        "devised",
        "engineered",
        "installed",
        "operated",
        "optimised",
        "overhauled",
        "programmed",
        "repaired",
        "solved",
        "standardised",
        "standardized",
        "streamlined",
        "upgraded",
        "validated",
        "verified",
        # Leadership and project delivery
        "achieved",
        "administered",
        "allocated",
        "assigned",
        "attained",
        "completed",
        "consolidated",
        "coordinated",
        "delegated",
        "directed",
        "executed",
        "organised",
        "organized",
        "oversaw",
        "planned",
        "prioritised",
        "prioritized",
        "produced",
        "scheduled",
        "supervised",
        # Communication and collaboration
        "advised",
        "authored",
        "clarified",
        "collaborated",
        "combined",
        "communicated",
        "delivered",
        "demonstrated",
        "documented",
        "drafted",
        "edited",
        "explained",
        "facilitated",
        "presented",
        "proposed",
        "recommended",
        "reported",
        "translated",
        "wrote",
        # Creation and improvement
        "accelerated",
        "adapted",
        "conceptualised",
        "conceptualized",
        "customised",
        "customized",
        "eliminated",
        "enabled",
        "enhanced",
        "established",
        "expanded",
        "generated",
        "initiated",
        "introduced",
        "performed",
        "published",
        "redesigned",
        "reorganised",
        "reorganized",
        "revised",
        "simplified",
        "strengthened",
        "structured",
        "transformed",
        "updated",
        # Teaching and support
        "assisted",
        "coached",
        "educated",
        "guided",
        "instructed",
        "provided",
        "represented",
        "taught",
        "trained",
    }
)

LEADING_LIST_MARKERS = re.compile(r"^(?:(?:[•‣▪●◦∙·*+–—-]|\d+[.)])\s*)+")


def normalise_bullet(bullet: str) -> str:
    text = re.sub(
        r"\s+", " ", bullet.replace("\ufeff", "").replace("\u200b", "")
    ).strip()
    return LEADING_LIST_MARKERS.sub("", text).strip()


VAGUE_BULLET_PHRASES = {
    "assisted with",
    "helped with",
    "responsible for",
    "worked on",
    "various tasks",
}


def extract_bullets(text: str) -> list[str]:
    return [
        unit.text
        for unit in segment_cv_text(text)
        if unit.kind == "bullet"
        and unit.section
        not in {
            "skills",
            "languages",
            "education",
            "certifications",
        }
    ]


def starts_with_action_verb(bullet: str) -> bool:
    words = re.findall(r"[a-zA-Z]+", normalise_bullet(bullet).casefold())

    if not words:
        return False

    return words[0] in ACTION_VERBS


def contains_measurable_impact(bullet: str) -> bool:
    return classify_quantification(bullet) == "outcome"


def find_vague_bullet_phrases(bullet: str) -> list[str]:
    normalized_bullet = normalise_bullet(bullet).casefold()

    return sorted(
        phrase for phrase in VAGUE_BULLET_PHRASES if phrase in normalized_bullet
    )


def analyse_bullet(bullet: str) -> BulletIssue:
    issues: list[str] = []

    if len(normalise_bullet(bullet).split()) < 6:
        issues.append("Bullet is too short")

    if not starts_with_action_verb(bullet):
        issues.append("Bullet does not start with a strong action verb")

    if classify_quantification(bullet) == "none":
        issues.append("Consider adding an outcome or scope detail, if supported")

    vague_phrases = find_vague_bullet_phrases(bullet)

    if vague_phrases:
        issues.append(f"Bullet contains vague wording: {', '.join(vague_phrases)}")

    return {
        "bullet": bullet,
        "issues": issues,
    }


def analyse_cv_bullets(cv_text: str) -> list[BulletIssue]:
    bullets = extract_bullets(cv_text)

    return [
        result for bullet in bullets if (result := analyse_bullet(bullet))["issues"]
    ]
