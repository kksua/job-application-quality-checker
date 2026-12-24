"""Conservative, source-grounded writing checks, independent of match scoring."""

import re
from collections import defaultdict
from dataclasses import dataclass, replace

from app.schemas.repetition import (
    RepetitionKind,
    RepetitionPassage,
    RepetitionRules,
    RepetitionScope,
    RepetitionWarning,
)
from app.services.bullet_analyser import ACTION_VERBS
from app.services.cv_parser import (
    LOCATION_PATTERN,
    detect_section,
    is_likely_job_title,
)
from app.services.scoring.role_alignment import ROLE_ALIASES
from app.services.skill_matcher import SKILL_ALIASES
from app.services.text_quality_analyser import STOP_WORDS

BULLET_PATTERN = re.compile(r"^(?:[-*]\s+|[•‣▪]\s*|\d+[.)]\s+)")

COMMON_WORDS = STOP_WORDS | {
    "and",
    "the",
    "for",
    "development",
    "application",
    "applications",
    "work",
    "working",
    "project",
    "projects",
    "team",
    "teams",
}
TECHNICAL_TERMS = (
    {
        "power bi",
        "html",
        "css",
        "blazor",
        "c#",
        "c++",
        "java",
        "excel",
        "tableau",
        "azure",
        "terraform",
        "jira",
        "figma",
        "aws certified cloud practitioner",
        "aws certified solutions architect",
        "pmp",
        "certified scrum master",
    }
    | {alias.lower() for aliases in SKILL_ALIASES.values() for alias in aliases}
    | {alias for aliases in ROLE_ALIASES.values() for alias in aliases}
)
OPENING_VERBS = ACTION_VERBS | {
    "added",
    "analysed",
    "analyzed",
    "configured",
    "coordinated",
    "delivered",
    "deployed",
    "documented",
    "investigated",
    "maintained",
    "organised",
    "organized",
    "optimised",
    "planned",
    "resolved",
    "supported",
    "wrote",
}


def canonical(text: str) -> str:
    return re.sub(r"\s+", " ", text.casefold().replace("’", "'")).strip()


def term_pattern(term: str) -> re.Pattern[str]:
    return re.compile(
        r"(?<!\w)" + re.escape(term).replace(r"\ ", r"\s+") + r"(?!\w)", re.I
    )


@dataclass(frozen=True)
class Passage:
    text: str
    section: str
    entry: str | None
    entry_id: int | None
    line: int
    end_line: int
    start: int
    bullet: bool

    def public(self, text: str | None = None, offset: int = 0) -> RepetitionPassage:
        return RepetitionPassage(
            id=f"source-{self.start + offset}",
            text=text or self.text,
            section=self.section,
            entry=self.entry,
            line=self.line,
            end_line=self.end_line,
        )

    @property
    def narrative(self) -> bool:
        if self.bullet:
            return True
        if self.section in {"header", "skills", "languages", "certifications"}:
            return False
        return self.section == "summary" or bool(re.search(r"[.!?]$", self.text))


def passages_from_text(text: str) -> list[Passage]:
    passages: list[Passage] = []
    section = "header"
    headers: list[str] = []
    entry: str | None = None
    entry_id: int | None = None
    next_entry = 0
    had_bullets = False
    pending: Passage | None = None
    offset = 0
    boundary = True

    for number, raw in enumerate(text.splitlines(keepends=True), 1):
        line = raw.strip()
        start = offset + len(raw) - len(raw.lstrip())
        offset += len(raw)
        detected = detect_section(line) if line else None
        if not line or detected:
            if pending:
                passages.append(pending)
                pending = None
            boundary = True
            if detected:
                section = detected
                headers, entry, entry_id, had_bullets = [], None, None, False
            continue
        prefix = BULLET_PATTERN.match(line)
        metadata = bool(
            "|" in line
            or is_likely_job_title(line)
            or LOCATION_PATTERN.fullmatch(line)
            or re.search(r"\b(?:19|20)\d{2}\b", line)
        )
        continuation = (
            pending is not None
            and pending.bullet
            and not prefix
            and not boundary
            and not metadata
            and (
                raw.startswith(("  ", "\t"))
                or line[0].islower()
                or not re.search(r"[.!?]$", pending.text)
            )
        )
        if continuation and pending:
            pending = Passage(
                text=f"{pending.text} {line}",
                section=pending.section,
                entry=pending.entry,
                entry_id=pending.entry_id,
                line=pending.line,
                end_line=number,
                start=pending.start,
                bullet=True,
            )
            continue
        if pending:
            passages.append(pending)
            pending = None
        if prefix:
            if section in {"experience", "projects"} and entry_id is None and headers:
                next_entry += 1
                entry_id, entry = next_entry, " | ".join(headers[-4:])
            pending = Passage(
                text=line[prefix.end() :].strip(),
                section=section,
                entry=entry,
                entry_id=entry_id,
                line=number,
                end_line=number,
                start=start + prefix.end(),
                bullet=True,
            )
            had_bullets = True
        else:
            if section in {"experience", "projects"}:
                if had_bullets:
                    headers, entry, entry_id, had_bullets = [], None, None, False
                headers.append(line)
            if (
                section == "summary"
                and not boundary
                and passages
                and passages[-1].section == "summary"
            ):
                previous = passages.pop()
                passages.append(
                    replace(previous, text=f"{previous.text} {line}", end_line=number)
                )
            else:
                passages.append(
                    Passage(
                        text=line,
                        section=section,
                        entry=entry,
                        entry_id=entry_id,
                        line=number,
                        end_line=number,
                        start=start,
                        bullet=False,
                    )
                )
        boundary = False
    if pending:
        passages.append(pending)
    return passages


def technical_terms(passages: list[Passage], rules: RepetitionRules) -> set[str]:
    common = COMMON_WORDS | {canonical(word) for word in rules.additional_common_words}
    terms = TECHNICAL_TERMS | {
        canonical(term) for term in rules.additional_technical_terms
    }
    for passage in passages:
        if passage.section in {"skills", "certifications"}:
            for value in re.split(r"[,;|•]", passage.text):
                term = canonical(value)
                if 1 <= len(term.split()) <= 7 and len(term) <= 100:
                    terms.add(term)
        elif not passage.bullet and is_likely_job_title(passage.text):
            for value in passage.text.split("|"):
                if is_likely_job_title(value) and len(value.split()) <= 7:
                    terms.add(canonical(value))
    return {term for term in terms if term and term not in common}


def analyse_repetition(
    text: str,
    rules: RepetitionRules | None = None,
) -> list[RepetitionWarning]:
    rules = rules or RepetitionRules()
    if not rules.enabled:
        return []
    passages = passages_from_text(text)
    warnings: list[RepetitionWarning] = []
    claimed: set[int] = set()
    copied_ranges: list[tuple[int, int]] = []

    def warn(
        kind: RepetitionKind,
        term: str,
        count: int,
        locations: list[RepetitionPassage],
        explanation: str,
        suggestion: str,
        scope: RepetitionScope = "cv",
    ) -> None:
        warnings.append(
            RepetitionWarning(
                id=f"{kind}-{locations[0].id}-{len(warnings)}",
                kind=kind,
                classification=(
                    "possible_duplication"
                    if kind == "duplicate_content"
                    else "optional_wording"
                ),
                scope=scope,
                term=term,
                count=count,
                passages=locations,
                explanation=explanation,
                suggestion=suggestion,
            )
        )

    # Prefer one duplicate-content warning over stylistic warnings about the same copy.
    duplicates: dict[str, list[tuple[Passage, str, int]]] = defaultdict(list)
    for passage in passages:
        if not passage.narrative:
            continue
        candidates = [(passage.text, 0)]
        sentences = list(re.finditer(r"\S.*?(?:[.!?](?=\s|$)|$)", passage.text))
        if not passage.bullet or len(sentences) > 1:
            candidates.extend(
                (match.group().strip(), match.start()) for match in sentences
            )
        for content, shift in candidates:
            if len(re.findall(r"\b\w+\b", content)) >= rules.duplicate_min_words:
                key = canonical(content).rstrip(".!?")
                duplicates[key].append((passage, content, shift))
    groups = sorted(duplicates.values(), key=lambda group: -len(group[0][1]))
    for duplicate_group in groups:
        unique = {
            (p.start + shift): (p, value, shift) for p, value, shift in duplicate_group
        }
        available = [
            (p, value, shift)
            for p, value, shift in unique.values()
            if not any(
                p.start + shift >= start and p.start + shift + len(value) <= end
                for start, end in copied_ranges
            )
        ]
        if len(available) < rules.duplicate_minimum:
            continue
        locations = [p.public(value, shift) for p, value, shift in available]
        warn(
            "duplicate_content",
            available[0][1],
            len(locations),
            locations,
            "Identical content appears more than once. It may add no distinct "
            "information, "
            "but similar work in different roles can be legitimate.",
            "Check what you personally contributed in each location. Keep both if"
            " accurate, "
            "or distinguish them using facts you can confirm. Nothing is deleted "
            "automatically.",
        )
        claimed.update(p.start for p, _, _ in available)
        copied_ranges.extend(
            (p.start + shift, p.start + shift + len(value))
            for p, value, shift in available
        )

    stuffing: dict[str, list[tuple[Passage, int]]] = defaultdict(list)
    patterns = [
        (term, term_pattern(term)) for term in sorted(technical_terms(passages, rules))
    ]
    for passage in passages:
        if passage.start in claimed:
            continue
        # A paragraph may legitimately discuss one technology in several sentences.
        # Evaluate stuffing inside each sentence, never from a whole-CV frequency.
        for sentence in re.finditer(r"\S.*?(?:[.!?](?=\s|$)|$)", passage.text):
            value = sentence.group().strip()
            size = max(1, len(re.findall(r"\b\w+\b", value)))
            matches = []
            for term, pattern in patterns:
                count = len(pattern.findall(value))
                share = count * len(term.split()) / size
                if (
                    count >= rules.stuffing_minimum
                    and share >= rules.stuffing_min_share
                ):
                    matches.append((term, count))
            if matches:
                term, count = max(
                    matches,
                    key=lambda match: (
                        len(match[0].split()),
                        match[1],
                        len(match[0]),
                    ),
                )
                local = replace(
                    passage, text=value, start=passage.start + sentence.start()
                )
                stuffing[term].append((local, count))
                claimed.add(passage.start)
    for term, stuffing_group in stuffing.items():
        warn(
            "keyword_stuffing",
            term,
            sum(count for _, count in stuffing_group),
            [p.public() for p, _ in stuffing_group],
            f"'{term}' is repeated densely within the same passage. "
            "These repeated labels "
            "may add no information; mentions in different CV sections are not "
            "counted here.",
            f"Keep the precise term '{term}' "
            "and describe the distinct contribution once. "
            "Remove redundant mentions instead of replacing technical terms with "
            "vague synonyms.",
            "passage",
        )

    for phrase in dict.fromkeys(canonical(value) for value in rules.generic_phrases):
        pattern = term_pattern(phrase)
        phrase_group = [
            (p, len(pattern.findall(p.text)))
            for p in passages
            if p.start not in claimed
        ]
        phrase_group = [(p, count) for p, count in phrase_group if count]
        count = sum(count for _, count in phrase_group)
        if phrase and count >= rules.phrase_minimum:
            warn(
                "generic_phrase",
                phrase,
                count,
                [p.public() for p, _ in phrase_group],
                f"'{phrase}' repeatedly describes involvement "
                "without making your contribution clear.",
                "What did you personally do in each passage? Describe that "
                "contribution only "
                "when supported by your CV. Do not assume hands-on implementation, "
                "leadership or results.",
            )
            claimed.update(p.start for p, _ in phrase_group)

    verbs: dict[str, list[Passage]] = defaultdict(list)
    known_verbs = OPENING_VERBS | {
        canonical(verb) for verb in rules.additional_action_verbs
    }
    for passage in passages:
        opening = re.match(r"[A-Za-z]+", passage.text)
        if passage.bullet and passage.start not in claimed and opening:
            verb = opening.group().lower()
            if verb in known_verbs:
                verbs[verb].append(passage)
    for verb, verb_group in verbs.items():
        scopes: list[tuple[RepetitionScope, list[Passage]]] = []
        if len(verb_group) >= rules.cv_verb_minimum:
            scopes.append(("cv", verb_group))
        else:
            entries: dict[int, list[Passage]] = defaultdict(list)
            for passage in verb_group:
                if passage.section == "experience" and passage.entry_id is not None:
                    entries[passage.entry_id].append(passage)
            scopes.extend(
                ("experience_entry", entry)
                for entry in entries.values()
                if len(entry) >= rules.entry_verb_minimum
            )
        for scope, verb_locations in scopes:
            warn(
                "action_verb",
                verb,
                len(verb_locations),
                [p.public() for p in verb_locations],
                f"'{verb}' opens {len(verb_locations)} bullets "
                + (
                    "in the same experience entry. "
                    if scope == "experience_entry"
                    else "across the CV. "
                )
                + "Optional variety could make the contributions easier to scan.",
                "Use a more specific opening verb only where accurate, such as Built,"
                " Implemented "
                "or Added. Keep the original if it best describes your work; do not "
                "imply greater responsibility.",
                scope,
            )
    return warnings
