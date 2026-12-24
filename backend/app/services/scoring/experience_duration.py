"""Conservative professional tenure and minimum-experience requirements."""

import calendar
import math
import re
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

from app.schemas.experience import DurationAssessment, ProfessionalRoleAssessment
from app.services.scoring.experience_evidence import (
    Entry,
    meaningful_terms,
    positive_skills,
    skills_in,
    task_features,
)
from app.services.scoring.role_alignment import extract_roles

MONTHS = {
    name.lower(): number
    for number in range(1, 13)
    for name in (calendar.month_name[number], calendar.month_abbr[number])
}
MONTHS["sept"] = 9
MONTH = (
    r"(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|"
    r"May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sept?(?:ember)?|"
    r"Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?"
)
TOKEN = (
    rf"(?:\d{{4}}-\d{{2}}-\d{{2}}|\d{{4}}-\d{{2}}|\d{{1,2}}/\d{{4}}|"
    rf"(?:\d{{1,2}}\s+)?{MONTH}\s+\d{{4}}|(?:19|20)\d{{2}})"
)
END = r"(?:present|current|now|ongoing|en cours|aujourd'hui)"
DATE_RANGE = re.compile(
    rf"(?<!\d)({TOKEN})\s*(?:to|[–—-])\s*({TOKEN}|{END})(?!\d)", re.I
)
SHARED_YEAR = re.compile(rf"\b({MONTH})\s*[-–—]\s*({MONTH})\s+(\d{{4}})\b", re.I)
NUMBERS = {
    "a": 1,
    "an": 1,
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
}
NUMBER = r"(?:\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|an?)"
MINIMUM = re.compile(
    rf"\b(?P<low>{NUMBER})(?:\s*(?:[-–—]|to)\s*(?P<high>{NUMBER}))?"
    r"\s*\+?\s*-?\s*(?P<unit>years?|yrs?|months?|mos?)\b",
    re.I,
)


@dataclass(frozen=True)
class Interval:
    start: date
    end: date  # Exclusive boundary, never later than the assessment date.
    precision: Literal["day", "month", "year"]
    uncertain: bool = False


def next_month(value: date) -> date:
    return date(value.year + (value.month == 12), value.month % 12 + 1, 1)


def date_token(value: str, end: bool) -> tuple[date, Literal["day", "month", "year"]]:
    value = value.strip().lower().replace(".", "")
    if re.fullmatch(r"\d{4}", value):
        # Latest possible start vs earliest possible end: a guaranteed lower bound.
        return date(int(value) + (not end), 1, 1), "year"
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return date.fromisoformat(value), "day"
    if re.fullmatch(r"\d{4}-\d{2}", value):
        year, month = map(int, value.split("-"))
        result = date(year, month, 1)
    elif re.fullmatch(r"\d{1,2}/\d{4}", value):
        month, year = map(int, value.split("/"))
        result = date(year, month, 1)
    else:
        parts = value.split()
        if len(parts) == 3:
            return date(int(parts[2]), MONTHS[parts[1]], int(parts[0])), "day"
        result = date(int(parts[1]), MONTHS[parts[0]], 1)
    return (next_month(result) if end else result), "month"


def parse_interval(text: str, as_of: date) -> tuple[Interval | None, str | None]:
    expanded = SHARED_YEAR.sub(lambda m: f"{m[1]} {m[3]} – {m[2]} {m[3]}", text)
    found = list(DATE_RANGE.finditer(expanded))
    if len(found) != 1:
        return None, "Missing or ambiguous start/end dates."
    match = found[0]
    try:
        ongoing = re.fullmatch(END, match[2], re.I) is not None
        if not ongoing and int(re.findall(r"\d{4}", match[2])[0]) < int(
            re.findall(r"\d{4}", match[1])[0]
        ):
            return None, "End date precedes start date."
        start, first_precision = date_token(match[1], False)
        if ongoing:
            end, last_precision = as_of + timedelta(days=1), first_precision
        else:
            end, last_precision = date_token(match[2], True)
            if last_precision == "day":
                end += timedelta(days=1)
        if start > as_of:
            return None, "Future professional dates are not counted."
        if "year" in {first_precision, last_precision}:
            # Same/adjacent year-only ranges can establish no positive minimum.
            end = max(start, end)
        if end < start:
            return None, "End date precedes start date."
        clipped = end > as_of + timedelta(days=1)
        if clipped:
            end = as_of + timedelta(days=1)
        precision: Literal["day", "month", "year"] = (
            "year"
            if "year" in {first_precision, last_precision}
            else "month"
            if "month" in {first_precision, last_precision}
            else "day"
        )
        return Interval(start, end, precision, precision == "year"), (
            "Year-only dates provide a conservative lower-bound duration."
            if precision == "year"
            else "Future end date clipped to the assessment date; "
            "no future tenure counted."
            if clipped
            else None
        )
    except (ValueError, KeyError, IndexError):
        return None, "Unrecognised or invalid date values."


def completed_months(start: date, end: date) -> int:
    return max(
        0,
        (end.year - start.year) * 12 + end.month - start.month - (end.day < start.day),
    )


def merged_months(intervals: list[Interval]) -> int:
    merged: list[tuple[date, date]] = []
    for interval in sorted(intervals, key=lambda value: value.start):
        if merged and interval.start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], interval.end))
        else:
            merged.append((interval.start, interval.end))
    return sum(completed_months(start, end) for start, end in merged)


@dataclass(frozen=True)
class DurationRequirement:
    text: str
    required_months: int
    skills: frozenset[str]
    scope: str


def minimum_requirements(job: str) -> list[DurationRequirement]:
    requirements: list[DurationRequirement] = []
    seen: set[tuple[int, frozenset[str], frozenset[str]]] = set()
    experience_heading = False
    for line in job.splitlines():
        if re.fullmatch(
            r"\s*(?:experience|minimum experience|requirements|qualifications)\s*:?\s*",
            line,
            re.I,
        ):
            experience_heading = True
            continue
        for clause in re.split(r"[;\n]|(?<=[.!?])\s+(?=[A-Z])", line):
            original_clause = clause
            clause = re.sub(
                rf"\bbetween\s+({NUMBER})\s+and\s+({NUMBER})\b",
                r"\1 to \2",
                clause,
                flags=re.I,
            )
            matches = list(MINIMUM.finditer(clause))
            for index, match in enumerate(matches):
                before = clause[: match.start()]
                prefix = re.split(r"[,;]", before)[-1]
                if index:
                    prefix = clause[
                        max(
                            matches[index - 1].end(), match.start() - len(prefix)
                        ) : match.start()
                    ]
                stop = (
                    matches[index + 1].start()
                    if index + 1 < len(matches)
                    else len(clause)
                )
                suffix = re.split(r"[,;]", clause[match.end() : stop])[0]
                if index + 1 < len(matches):
                    suffix = re.split(r"\b(?:including|and [\w.+# ]+\(?)\s*$", suffix)[
                        0
                    ]
                scope = (
                    prefix
                    if skills_in(prefix)
                    and (
                        re.search(r"[:(]\s*$", prefix)
                        or (
                            not skills_in(suffix)
                            and not re.search(
                                r"\b(?:overall|professional|total)\b", suffix, re.I
                            )
                        )
                    )
                    else suffix
                )
                context = prefix + " " + match[0] + " " + scope
                if re.search(
                    r"\b(?:up to|at most|maximum|under|less than)\s*$", prefix, re.I
                ):
                    continue
                if re.search(
                    r"\b(?:preferred|ideally|nice.to.have|bonus|desired)\b",
                    context,
                    re.I,
                ):
                    continue
                if (
                    not experience_heading
                    and not re.search(
                        (
                            r"\b(?:experience|professional|commercial|hands.on|"
                            r"minimum|at least)\b"
                        ),
                        context,
                        re.I,
                    )
                    and not skills_in(scope)
                ):
                    continue
                if re.search(
                    r"\b(?:degree|study|education|college)\b", context, re.I
                ) and not re.search(r"\bexperience\b", suffix, re.I):
                    continue
                low = match["low"].lower()
                number = NUMBERS[low] if low in NUMBERS else float(low)
                months = math.ceil(
                    number
                    * (12 if match["unit"].lower().startswith(("year", "yr")) else 1)
                )
                if months <= 0:
                    continue
                skills = skills_in(scope)
                # "Python or Java" permits either; "Python and Java" has a
                # separate minimum for each, without requiring simultaneous use.
                scopes = (
                    [frozenset(skills)]
                    if re.search(r"\bor\b", scope, re.I)
                    else [frozenset([skill]) for skill in sorted(skills)]
                    or [frozenset()]
                )
                for skill_scope in scopes:
                    key = (
                        months,
                        skill_scope,
                        frozenset(meaningful_terms(scope))
                        if not skill_scope
                        else frozenset(),
                    )
                    if key not in seen:
                        seen.add(key)
                        requirements.append(
                            DurationRequirement(
                                original_clause.strip(), months, skill_scope, scope
                            )
                        )
    return requirements


def professional_roles(
    entries: list[Entry], as_of: date
) -> tuple[list[ProfessionalRoleAssessment], dict[str, Interval]]:
    roles: list[ProfessionalRoleAssessment] = []
    intervals: dict[str, Interval] = {}
    for entry in entries:
        if entry.source != "professional":
            continue
        raw = " | ".join(entry.headers)
        interval, note = parse_interval(raw, as_of)
        role = ProfessionalRoleAssessment(
            id=entry.id, title=entry.label, date_text=raw, date_note=note
        )
        if interval:
            intervals[entry.id] = interval
            role.start_date, role.end_date = (
                interval.start.isoformat(),
                interval.end.isoformat(),
            )
            role.precision = interval.precision
            role.months = merged_months([interval])
        roles.append(role)
    return roles, intervals


def assess_duration(
    job: str,
    entries: list[Entry],
    relevant: set[str],
    roles: list[ProfessionalRoleAssessment],
    intervals: dict[str, Interval],
) -> list[DurationAssessment]:
    results: list[DurationAssessment] = []
    job_roles = extract_roles(job)
    for requirement in minimum_requirements(job):
        selected: list[str] = []
        scope_terms = meaningful_terms(requirement.scope) - {
            "related",
            "similar",
            "role",
            "position",
        }
        for entry in entries:
            if entry.source != "professional":
                continue
            # A global Skills section or personal project never grants role tenure.
            context = " ".join(entry.headers[:2] + entry.passages)
            if requirement.skills:
                applicable = bool(requirement.skills & positive_skills(context))
                # The same technology in an unrelated profession does not meet
                # an explicitly scoped minimum such as Python backend work.
                scope_topics = task_features(requirement.scope, "perform").topics
                context_topics = task_features(context, "perform").topics
                applicable = applicable and all(
                    topic in context_topics
                    or (topic == "backend_services" and "api" in context_topics)
                    for topic in scope_topics
                )
            elif scope_terms:
                scope_topics = task_features(requirement.scope, "build").topics
                context_topics = task_features(context, "build").topics
                applicable = bool(scope_terms & meaningful_terms(context)) or bool(
                    scope_topics and scope_topics <= context_topics
                )
            elif relevant:
                applicable = entry.id in relevant
            elif job_roles:
                applicable = bool(extract_roles(" ".join(entry.headers)) & job_roles)
                if not applicable:
                    context_topics = task_features(context, "build").topics
                    role_topics = {
                        "frontend_developer": {"user_interfaces"},
                        "backend_developer": {"backend_services", "api"},
                        "software_engineer": {
                            "user_interfaces",
                            "backend_services",
                            "api",
                        },
                    }
                    applicable = any(
                        context_topics & role_topics.get(role, set())
                        for role in job_roles
                    )
            else:
                applicable = True
            if applicable:
                selected.append(entry.id)
        known: list[Interval] = []
        known_ids: set[str] = set()
        unknown: list[str] = []
        notes: list[str] = []
        for key in selected:
            interval = intervals.get(key)
            if interval is None:
                unknown.append(key)
                continue
            entry = next(item for item in entries if item.id == key)
            dated_skill: list[Interval] = []
            partial_skill = False
            if requirement.skills:
                for passage in entry.passages:
                    if not requirement.skills & positive_skills(passage):
                        continue
                    if DATE_RANGE.search(passage):
                        period, _ = parse_interval(
                            passage, date.fromisoformat(interval.end.isoformat())
                        )
                        if (
                            period
                            and period.start >= interval.start
                            and period.end <= interval.end
                        ):
                            dated_skill.append(period)
                        else:
                            partial_skill = True
                    elif MINIMUM.search(passage) and re.search(
                        r"\b(?:for|over|last|during)\b", passage, re.I
                    ):
                        partial_skill = True
            if dated_skill:
                known.extend(dated_skill)
                known_ids.add(key)
                notes.append(
                    "Explicit skill subperiods were used instead of the "
                    "full employment interval."
                )
            elif partial_skill:
                unknown.append(key)
                notes.append(
                    "A skill-specific subperiod is mentioned but cannot "
                    "be safely dated and merged."
                )
            else:
                known.append(interval)
                known_ids.add(key)
        # Unscoped bullets may support a responsibility, but cannot establish
        # that the work was professional or attach dates to it.
        for entry in entries:
            if (
                entry.source == "unspecified"
                and entry.passages
                and (
                    not requirement.skills
                    or requirement.skills & positive_skills(" ".join(entry.passages))
                )
            ):
                unknown.append(entry.id)
        uncertain = any(interval.uncertain for interval in known)
        months = merged_months(known) if known else (None if unknown else 0)
        score = (
            min(months / requirement.required_months, 1) * 100
            if months is not None
            else None
        )
        gap = max(0, requirement.required_months - (months or 0))
        status: Literal["met", "shortfall", "unknown"] = (
            "met" if not gap else "unknown" if unknown or uncertain else "shortfall"
        )
        if uncertain:
            notes.append(
                "Year-only dates establish a lower bound; "
                "a remaining gap is not a confirmed shortfall."
            )
        if any(
            entry.source == "unspecified" and entry.id in unknown for entry in entries
        ):
            notes.append("Unscoped CV evidence cannot establish professional tenure.")
        if unknown:
            notes.append("Undated relevant roles are unknown, not zero-duration roles.")
        if requirement.skills:
            notes.append(
                "Skill duration uses dated roles with role-local "
                "skill evidence; it does not use a global skills "
                "list or personal projects."
            )
        assessed_count = len(set(selected) | set(unknown))
        results.append(
            DurationAssessment(
                text=requirement.text,
                skills=sorted(requirement.skills),
                required_months=requirement.required_months,
                relevant_months=months,
                duration_score=score,
                status=status,
                shortfall_months=gap if status == "shortfall" else None,
                months_not_demonstrated=gap,
                assessment_coverage=round(len(known_ids) / assessed_count * 100, 2)
                if assessed_count
                else 100,
                role_ids=selected,
                unknown_role_ids=unknown,
                notes=notes,
            )
        )
        for role in roles:
            if role.id in selected:
                role.relevant = True
    return results
