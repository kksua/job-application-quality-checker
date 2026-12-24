"""Contextual, citation-based responsibility matching without an LLM."""

import re
from dataclasses import dataclass, field, replace
from typing import Literal

from app.schemas.experience import ExperienceEvidence, ResponsibilityAssessment
from app.services.cv_parser import detect_section, is_likely_job_title, is_location_line
from app.services.skill_matcher import SKILL_ALIASES, contains_skill
from app.services.text_units import BULLET_PATTERN

# These express task intent; writing-quality ACTION_VERBS never determines relevance.
ACTIONS = {
    "perform": r"perform(?:ed|ing)?|conduct(?:ed|ing)?|execut(?:e|ed|ing)|run|ran",
    "build": (
        r"build|built|building|develop(?:ed|ing|ment)?|"
        r"implement(?:ed|ing)?|creat(?:e|ed|ing)|"
        r"engineer(?:ed)?|writ(?:e|ing)|wrote|add(?:ed|"
        r"ing)?"
    ),
    "work_with": r"work(?:ed|ing)? with",
    "review": r"review(?:ed|ing|s)?",
    "design": r"design(?:ed|ing)?|architect(?:ed|ing)?",
    "test": r"test(?:ed|ing)?|validat(?:e|ed|ing)|verif(?:y|ied|ying)",
    "integrate": r"integrat(?:e|ed|ing)|consum(?:e|ed|ing)|connect(?:ed|ing)?",
    "deploy": r"deploy(?:ed|ing|ment)?|releas(?:e|ed|ing)",
    "maintain": r"maintain(?:ed|ing)?|maintenance|support(?:ed|ing)?",
    "optimize": (
        r"optimi[sz](?:e|ed|ing|ation)|improv(?:e|ed|ing)|"
        r"reduc(?:e|ed|ing)|accelerat(?:e|ed|ing)|"
        r"refactor(?:ed|ing)?"
    ),
    "analyze": r"analy[sz](?:e|ed|ing)|analysis|assess(?:ed|ing)?|evaluat(?:e|ed|ing)",
    "automate": r"automat(?:e|ed|ing|ion)|streamlin(?:e|ed|ing)",
    "document": r"document(?:ed|ing|ation)?",
    "collaborate": (
        r"collaborat(?:e|ed|ing|ion)|work(?:ed|ing)? closely "
        r"with|coordinat(?:e|ed|ing)"
    ),
    "manage": r"manag(?:e|ed|ing|ement)|plan(?:ned|ning)?|deliver(?:ed|ing)?",
    "lead": r"lead(?:ing)?|led|supervis(?:e|ed|ing)",
    "mentor": r"mentor(?:ed|ing)?|train(?:ed|ing)?|coach(?:ed|ing)?",
    "monitor": r"monitor(?:ed|ing)?|observ(?:e|ed|ing)",
    "debug": (
        r"debug(?:ged|ging)?|troubleshoot(?:ing)?|fix(?:ed|"
        r"ing)?|resolv(?:e|ed|ing)"
    ),
    "research": r"research(?:ed|ing)?|investigat(?:e|ed|ing)",
}
ACTION_PATTERN = re.compile(r"\b(?:" + "|".join(ACTIONS.values()) + r")\b", re.I)
ACTION_MATCHERS = {
    key: re.compile(r"(?:" + value + r")\Z", re.I) for key, value in ACTIONS.items()
}
TOPICS = {
    "software_code": r"\b(?:code|coding|programming|features?)\b",
    "code_review": r"\b(?:code reviews?|pull requests?|merge requests?)\b",
    "functional_tests": r"\bfunctional(?: and unit)? testing\b|\bfunctional tests?\b",
    "api": r"\b(?:apis?|endpoints?|restful|rest\s+apis?)\b",
    "user_interfaces": (
        r"\b(?:interfaces?|components?|dashboards?|frontend|"
        r"front.end|ui|ux|accessibility|responsive)\b"
    ),
    "backend_services": (
        r"\b(?:backend|back.end|servers?|microservices?|"
        r"backend services?)\b"
    ),
    "databases": (
        r"\b(?:databases?|queries|query|schema|migrations?|"
        r"indexes?|indexing|pagination)\b"
    ),
    "unit_tests": r"\bunit(?: and functional)?\s+test(?:s|ing)?\b|\bcomponent tests?\b",
    "integration_tests": r"\bintegration\s+tests?\b|\bintegration testing\b",
    "tests": (
        r"\b(?:tests?|testing|pytest|vitest|jest|playwright|"
        r"coverage|quality assurance)\b"
    ),
    "ci_cd": (
        r"\b(?:ci/?cd|continuous integration|continuous "
        r"delivery|github actions|build pipelines?)\b"
    ),
    "cloud": r"\b(?:cloud|aws|azure|gcp|kubernetes|containers?|docker)\b",
    "data_pipelines": r"\b(?:etl|elt|data pipelines?|data ingestion|data processing)\b",
    "data_analysis": (
        r"\b(?:data analysis|datasets?|statistical|statistics|"
        r"analytics|data insights)\b"
    ),
    "reporting": r"\b(?:reports?|reporting|business intelligence|power bi|tableau)\b",
    "machine_learning": (
        r"\b(?:machine learning|models?|llms?|artificial "
        r"intelligence|neural|predictions?)\b"
    ),
    "retrieval": r"\b(?:rag|retrieval|embeddings?|vector search|vector databases?)\b",
    "documentation": (
        r"\b(?:documentation|technical guides?|manuals?|"
        r"specifications?)\b"
    ),
    "security": (
        r"\b(?:security|authentication|authorization|"
        r"authorisation|vulnerabilities|access control)\b"
    ),
    "defects": (
        r"\b(?:bugs?|defects?|browser compatibility|layout "
        r"issues|errors?|incidents?)\b"
    ),
    "production": r"\b(?:production|observability|logs?|logging|metrics|alerts?)\b",
    "performance": (
        r"\b(?:performance|latency|response time|load time|"
        r"speed|bottlenecks?|duplicate code)\b"
    ),
    "workflows": (
        r"\b(?:workflows?|business processes|enrolment|"
        r"enrollment|administrative)\b"
    ),
    "stakeholders": (
        r"\b(?:clients?|stakeholders?|designers?|engineers?|developers?|"
        r"product (?:managers?|team(?: members?)?)|customers?|requirements)\b"
    ),
    "mentoring": r"\b(?:interns?|junior developers?|students?|trainees?|workshops?)\b",
    "project_delivery": (
        r"\b(?:deadlines?|budgets?|schedules?|sprints?|"
        r"project delivery|project plans?)\b"
    ),
}
TOPIC_MATCHERS = {key: re.compile(value, re.I) for key, value in TOPICS.items()}
EXPERIENCE_SKILLS = {
    **SKILL_ALIASES,
    "java": {"java"},
    "c#": {"c#", "c sharp"},
    "c++": {"c++"},
    ".net": {".net", "dotnet"},
    "azure": {"azure"},
    "gcp": {"gcp", "google cloud"},
    "power bi": {"power bi", "powerbi"},
    "tableau": {"tableau"},
    "excel": {"excel"},
    "terraform": {"terraform"},
    "angular": {"angular"},
    "vue": {"vue", "vue.js"},
    "pytorch": {"pytorch"},
    "tensorflow": {"tensorflow"},
    "html": {"html"},
    "css": {"css"},
    "wordpress": {"wordpress"},
}
STOP = set(
    [
        "a",
        "an",
        "the",
        "and",
        "or",
        "to",
        "of",
        "in",
        "on",
        "for",
        "with",
        "by",
        "from",
        "at",
        "as",
        "into",
        "through",
        "using",
        "use",
        "used",
        "will",
        "would",
        "must",
        "should",
        "have",
        "has",
        "had",
        "we",
        "you",
        "our",
        "your",
        "their",
        "its",
        "this",
        "that",
        "these",
        "those",
        "be",
        "been",
        "being",
        "are",
        "is",
        "was",
        "were",
        "it",
        "i",
        "my",
        "they",
        "them",
        "can",
        "able",
        "ability",
        "experience",
        "experienced",
        "professional",
        "relevant",
        "work",
        "working",
        "required",
        "minimum",
        "years",
        "year",
        "months",
        "month",
        "more",
        "least",
        "plus",
        "including",
        "strong",
        "good",
        "excellent",
        "proven",
        "hands",
        "hands-on",
        "knowledge",
        "skill",
        "skills",
        "customer",
        "customers",
        "internal",
        "external",
        "reusable",
        "responsive",
        "scalable",
        "reliable",
        "efficient",
        "clean",
        "maintainable",
        "tested",
        "several",
        "various",
        "responsibility",
        "responsibilities",
        "task",
        "tasks",
        "team",
        "teams",
        "project",
        "projects",
        "application",
        "applications",
        "software",
        "technical",
        "successful",
        "successfully",
        "new",
        "existing",
        "personal",
        "code",
        "outcome",
        "outcomes",
    ]
)
STOP.update({"seconds", "minutes", "hours", "days", "per", "percent", "percentage"})


def skills_in(text: str) -> set[str]:
    normalized = text.lower()
    return {
        key
        for key, aliases in EXPERIENCE_SKILLS.items()
        if any(contains_skill(normalized, alias) for alias in aliases)
    }


def positive_skills(text: str) -> set[str]:
    found: set[str] = set()
    for skill, aliases in EXPERIENCE_SKILLS.items():
        for alias in aliases:
            for match in re.finditer(rf"(?<!\w){re.escape(alias)}(?!\w)", text, re.I):
                prefix = text[max(0, match.start() - 70) : match.start()].lower()
                suffix = text[match.end() : match.end() + 30].lower()
                negated = bool(
                    re.search(
                        r"\b(?:no|not|never|without)\b(?:\s+[\w-]+){0,3}\s*$", prefix
                    )
                ) and not re.search(r"\bnot only\b", prefix)
                if not negated and not re.match(
                    (
                        r"\s+(?:was |is |has been )?(?:not|never) (?:used|"
                        r"applied|required)"
                    ),
                    suffix,
                ):
                    found.add(skill)
    return found


def meaningful_terms(text: str) -> set[str]:
    words = [
        word.rstrip(".") for word in re.findall(r"[a-z][a-z0-9+#.]*", text.lower())
    ]
    return {
        word[:-1]
        if len(word) > 4 and word.endswith("s") and not word.endswith("ss")
        else word
        for word in words
        if word not in STOP
        and not ACTION_PATTERN.fullmatch(word)
        and not re.fullmatch(r"\d+", word)
    }


@dataclass
class Entry:
    id: str
    source: Literal["professional", "project", "unspecified"]
    headers: list[str] = field(default_factory=list)
    passages: list[str] = field(default_factory=list)

    @property
    def label(self) -> str:
        return " | ".join(self.headers[:3]) or "Unspecified CV entry"


def section_name(line: str) -> str | None:
    extra = {
        "employment history": "experience",
        "internships": "experience",
        "alternance": "experience",
        "work history": "experience",
        "professional projects": "experience",
    }
    return extra.get(line.strip().lower().strip(":")) or detect_section(line)


def extract_entries(text: str) -> list[Entry]:
    entries: list[Entry] = []
    section: str | None = None
    current: Entry | None = None
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        heading = section_name(line)
        if heading:
            section = heading
            current = None
            continue
        marker = BULLET_PATTERN.match(line)
        if section not in {"experience", "projects", None}:
            continue
        source: Literal["professional", "project", "unspecified"] = (
            "professional"
            if section == "experience"
            else "project"
            if section == "projects"
            else "unspecified"
        )
        if marker:
            if current is None:
                current = Entry(f"entry-{len(entries)}", source)
                entries.append(current)
            current.passages.append(line[marker.end() :].strip())
        elif current and current.passages:
            # Wrapped prose belongs to the preceding bullet. A short metadata
            # line, pipe-separated header or date starts the following entry.
            continuation = bool(
                re.match(
                    (
                        r"(?:using|with|and|to|for|across|through|including|"
                        r"alongside|as|from|in|on)\b"
                    ),
                    line,
                    re.I,
                )
            )
            header = not continuation and (
                "|" in line
                or bool(re.search(r"\b(?:19|20)\d{2}\b", line))
                or (len(line.split()) <= 8 and not re.search(r"[.!?]$", line))
            )
            if header:
                current = Entry(f"entry-{len(entries)}", source, [line])
                entries.append(current)
            else:
                current.passages[-1] += " " + line
        elif source != "unspecified":
            if (
                current
                and current.headers
                and re.search(r"\b(?:19|20)\d{2}\b", " ".join(current.headers))
                and not is_location_line(line)
                and is_likely_job_title(line)
            ):
                current = None
            if current is None:
                current = Entry(f"entry-{len(entries)}", source)
                entries.append(current)
            if (
                len(line.split()) >= 6
                and re.search(r"[.!?]$", line)
                and ACTION_PATTERN.search(line)
            ):
                current.passages.append(line)
            else:
                current.headers.append(line)
    for entry in entries:
        if entry.source == "professional" and re.search(
            r"\b(?:personal|academic|side|portfolio|self.directed) projects?\b",
            " ".join(entry.headers),
            re.I,
        ):
            entry.source = "project"
    return entries


@dataclass(frozen=True)
class Task:
    text: str
    action: str
    topics: frozenset[str]
    skills: frozenset[str]
    terms: frozenset[str]
    audiences: frozenset[str] = frozenset()
    object_text: str = ""

    @property
    def assessable(self) -> bool:
        return self.action != "unknown" and bool(
            self.terms and (self.topics or self.skills or len(self.terms) >= 2)
        )


AUDIENCES = {
    "engineering": r"\b(?:engineers?|developers?|engineering team)\b",
    "product": r"\bproduct (?:managers?|team(?: members?)?)\b",
    "design": r"\bdesigners?\b",
    "clients": r"\b(?:clients?|customers?)\b",
}
SOFTWARE_TOPICS = {
    "api",
    "user_interfaces",
    "backend_services",
    "unit_tests",
    "integration_tests",
    "functional_tests",
    "ci_cd",
    "retrieval",
    "software_code",
    "code_review",
}
TEST_TOPICS = {"tests", "unit_tests", "integration_tests", "functional_tests"}
DUTY_HEADING = re.compile(
    (
        r"^(?:key responsibilities|responsibilities|duties|"
        r"what you.ll do|your role)\s*(?::(.*))?$"
    ),
    re.I,
)
OTHER_HEADING = re.compile(
    (
        r"^(?:requirements|qualifications|skills|benefits|"
        r"about us|education|what you bring|what we offer|"
        r"candidate profile)\s*:?(?:\s*)$"
    ),
    re.I,
)
QUALIFICATION = re.compile(
    (
        r"\b(?:degree|bachelor|master.s|phd|computer science|"
        r"early in career|communication skills|familiarity|"
        r"knowledge of|hands.on experience|years? of "
        r"experience)\b"
    ),
    re.I,
)


def task_features(text: str, action: str, context: str = "") -> Task:
    # Tools used to build something do not turn into the object being built:
    # building an interface using an API is not implementing the API itself.
    obj = (
        re.split(
            r"\b(?:using|with|via|through|powered by)\b", text, maxsplit=1, flags=re.I
        )[0]
        if action in {"build", "design"}
        else text
    )
    topics = {key for key, matcher in TOPIC_MATCHERS.items() if matcher.search(obj)}
    skills = positive_skills(text)
    if skills & {"react", "angular", "vue", "html", "css"} and not topics & {
        "api",
        "backend_services",
        "databases",
    }:
        topics.add("user_interfaces")
    if skills & {"postgresql", "sql", "mongodb", "redis"} and action == "work_with":
        topics.add("databases")
    if action not in {
        "collaborate",
        "manage",
        "lead",
        "mentor",
        "research",
        "analyze",
        "maintain",
    }:
        topics.discard("stakeholders")
    if action == "document":
        topics.add("documentation")
    if action in {"build", "perform"} and "documentation" in topics:
        action = "document"
    if action == "perform" and "data_analysis" in topics:
        action = "analyze"
    if action == "review" and re.search(
        r"\b(?:code|pull requests?|merge requests?)\b", text, re.I
    ):
        topics.add("code_review")
    if action == "perform" and "code_review" in topics:
        action = "review"
    if action in {"build", "perform"} and topics & TEST_TOPICS:
        action = "test"
    if topics & (TEST_TOPICS - {"tests"}):
        topics.discard("tests")
    if action == "debug" and topics & {"defects", "software_code"}:
        topics.add("defects")
    audiences = (
        frozenset(
            key for key, pattern in AUDIENCES.items() if re.search(pattern, text, re.I)
        )
        if action == "collaborate"
        else frozenset()
    )
    terms = meaningful_terms(text)
    if topics & {"software_code", "code_review"} and re.search(r"\bcode\b", text, re.I):
        terms.add("code")
    return Task(
        text,
        action,
        frozenset(topics),
        frozenset(skills | positive_skills(context)),
        frozenset(terms),
        audiences,
        text,
    )


def _negative_or_observed(sentence: str, start: int, evidence: bool) -> bool:
    prefix = sentence[:start].lower()
    if re.search(
        r"\b(?:not|never|without)\s+(?:(?:yet|personally|directly)\s+)?$", prefix
    ):
        return True
    return evidence and bool(
        re.search(
            (
                r"\b(?:observed|familiar with|learned about|learning "
                r"about|plan to|planned to|planning to|hope to|"
                r"interested in|will|would|team that|colleagues who|"
                r"students to)\b[^.;]*$"
            ),
            prefix,
        )
    )


def _sentences(text: str) -> list[str]:
    # A bullet is a boundary; wrapped prose is not a separate responsibility.
    return [
        part.strip()
        for part in re.split(r"[;\n]+|(?<=[.!?])\s+(?=[A-Z])", text)
        if part.strip()
    ]


def extract_tasks(
    text: str, context: str = "", *, evidence: bool = False
) -> list[Task]:
    tasks: list[Task] = []
    for sentence in _sentences(text):
        # A list of activities after "participate in" contains independent
        # duties, not a debugging task that must also prove performance work.
        listing = re.search(r"\bparticipat(?:e|ed|ing) in\s+(.+)", sentence, re.I)
        if listing and _negative_or_observed(sentence, listing.start(), evidence):
            continue
        if listing and not _negative_or_observed(sentence, listing.start(), evidence):
            for part in re.split(r",\s*|\s+and\s+", listing[1]):
                if re.search(r"\bdebugging\b", part, re.I):
                    task = task_features("software defects", "debug", context)
                elif re.search(r"\bcode reviews?\b", part, re.I):
                    task = task_features("code reviews", "review", context)
                elif re.search(r"\bperformance improvements?\b", part, re.I):
                    task = task_features("application performance", "optimize", context)
                else:
                    tasks.extend(
                        replace(task, text=sentence)
                        for task in extract_tasks(part, context, evidence=evidence)
                    )
                    continue
                tasks.append(replace(task, text=sentence))
            continue
        # "tested" here is an adjective. Separate implementation and testing;
        # do not pretend the word "clean" verifies the quality of actual code.
        if re.search(r"\b(?:write|wrote|writing)\b.*\btested code\b", sentence, re.I):
            first = ACTION_PATTERN.search(sentence)
            if first and not _negative_or_observed(sentence, first.start(), evidence):
                tasks.extend(
                    replace(task_features(obj, action, context), text=sentence)
                    for action, obj in (
                        ("build", "software code"),
                        ("test", "software tests"),
                    )
                )
            continue
        matches: list[re.Match[str]] = []
        for match in ACTION_PATTERN.finditer(sentence):
            if _negative_or_observed(sentence, match.start(), evidence):
                continue
            # Nominal modifiers belong to the governing verb. Keep testing in
            # "performed unit and functional testing" and deployment in
            # "support deployment workflows" attached to their own objects.
            if matches and match[0].lower() in {
                "testing",
                "development",
                "deployment",
                "documentation",
                "analysis",
                "reviews",
            }:
                before = sentence[: match.start()].lower()
                if match[0].lower() != "testing" or re.search(
                    r"\b(?:unit|functional|integration|component|api)\s*$", before
                ):
                    continue
            matches.append(match)
        spans: list[tuple[str, str]] = []
        for index, match in enumerate(matches):
            action = next(
                key
                for key, matcher in ACTION_MATCHERS.items()
                if matcher.fullmatch(match[0])
            )
            end = (
                matches[index + 1].start()
                if index + 1 < len(matches)
                else len(sentence)
            )
            spans.append((action, sentence[match.end() : end].strip(" ,:;.-")))
        for index, (action, obj) in enumerate(spans):
            if not meaningful_terms(obj) and not skills_in(obj):
                following = next(
                    (
                        value
                        for _, value in spans[index + 1 :]
                        if meaningful_terms(value)
                    ),
                    "",
                )
                if following:
                    obj = following
                elif len(spans) == 1:
                    obj = sentence
            task = task_features(obj, action, context)
            tasks.append(replace(task, text=sentence))
    return tasks


def topic_covered(topic: str, evidence: Task) -> bool:
    return (
        topic in evidence.topics
        or (topic == "backend_services" and "api" in evidence.topics)
        or (topic == "tests" and bool(evidence.topics & TEST_TOPICS))
        or (topic == "software_code" and bool(evidence.topics & SOFTWARE_TOPICS))
    )


def contextual_anchors(task: Task) -> frozenset[str]:
    covered_terms = set().union(
        *(
            meaningful_terms(match[0])
            for topic in task.topics
            for match in TOPIC_MATCHERS[topic].finditer(task.object_text or task.text)
        )
    )
    skill_terms = set().union(
        *(
            meaningful_terms(alias)
            for skill in task.skills
            for alias in EXPERIENCE_SKILLS[skill]
        )
    )
    return frozenset(
        task.terms
        - covered_terms
        - skill_terms
        - {
            "service",
            "system",
            "user",
            "platform",
            "automatically",
            "software",
            "code",
            "test",
            "review",
            "modern",
            "web",
            "both",
            "across",
        }
    )


def _intro_covered(task: Task, listed: list[Task]) -> bool:
    candidates = [
        other
        for other in listed
        if other.action == task.action
        and task.skills <= other.skills
        and contextual_anchors(task) <= contextual_anchors(other)
    ]
    return bool(candidates) and (
        all(
            any(topic_covered(topic, other) for other in candidates)
            for topic in task.topics
        )
        if task.topics
        else any(task.terms <= other.terms for other in candidates)
    )


def _logical_jd_lines(text: str) -> list[str]:
    lines: list[str] = []
    pending = ""
    for raw in text.splitlines():
        line = raw.strip()
        heading = DUTY_HEADING.fullmatch(line) or OTHER_HEADING.fullmatch(line)
        if not line or heading or BULLET_PATTERN.match(line):
            if pending:
                lines.append(pending)
                pending = ""
            if heading:
                lines.append(line)
                continue
        if line:
            pending = (pending + " " + line).strip()
    if pending:
        lines.append(pending)
    return lines


def job_tasks(text: str) -> list[Task]:
    lines = _logical_jd_lines(text)
    explicit = any(DUTY_HEADING.fullmatch(line.strip()) for line in lines)
    listed: list[Task] = []
    intro: list[Task] = []
    section = "intro"
    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        heading = DUTY_HEADING.fullmatch(line)
        if heading:
            section = "duties"
            line = (heading[1] or "").strip()
            if not line:
                continue
        elif OTHER_HEADING.fullmatch(line):
            section = "other"
            continue
        marker = BULLET_PATTERN.match(line)
        passage = line[marker.end() :].strip() if marker else line
        if section == "other" or (
            section != "duties" and QUALIFICATION.search(passage)
        ):
            continue
        if explicit and section != "duties":
            if re.search(r"\byou(?: will|.ll)\b", passage, re.I):
                intro.extend(task for task in extract_tasks(passage) if task.assessable)
            continue
        extracted = extract_tasks(passage)
        listed.extend(extracted)
        if (
            not extracted
            and (section == "duties" or marker)
            and len(passage.split()) >= 3
        ):
            listed.append(
                Task(
                    passage,
                    "unknown",
                    frozenset(),
                    frozenset(),
                    frozenset(meaningful_terms(passage)),
                )
            )
    return listed + [task for task in intro if not _intro_covered(task, listed)]


def task_match_score(
    required: Task, evidence: Task, threshold: float, partial_credit: float
) -> float:
    action_matches = required.action == evidence.action or (
        required.action == "work_with"
        and evidence.action
        in {
            "build",
            "design",
            "integrate",
            "maintain",
            "optimize",
            "analyze",
            "debug",
            "perform",
        }
    )
    if not action_matches or not required.skills <= evidence.skills:
        return 0
    if required.topics:
        if not all(topic_covered(topic, evidence) for topic in required.topics):
            return 0
        anchors = contextual_anchors(required)
        if anchors and len(anchors & evidence.terms) / len(anchors) < threshold:
            return 0
    elif (
        not required.terms
        or len(required.terms & evidence.terms) / len(required.terms) < threshold
    ):
        return 0
    if (
        required.action == "collaborate"
        and required.audiences
        and not required.audiences <= evidence.audiences
    ):
        return partial_credit
    return 1


def task_matches(required: Task, evidence: Task, threshold: float) -> bool:
    return task_match_score(required, evidence, threshold, 0) == 1


def assess_responsibilities(
    job: str, entries: list[Entry], threshold: float, partial_credit: float = 0.5
) -> tuple[list[ResponsibilityAssessment], set[str]]:
    evidence = [
        (entry, passage, task)
        for entry in entries
        for passage in entry.passages
        for task in extract_tasks(passage, " ".join(entry.headers[:2]), evidence=True)
    ]
    results: list[ResponsibilityAssessment] = []
    seen: set[tuple[object, ...]] = set()
    relevant_roles: set[str] = set()
    for task in job_tasks(job):
        key = (
            task.action,
            task.topics,
            task.skills,
            task.audiences,
            contextual_anchors(task),
        )
        if key in seen:
            continue
        seen.add(key)
        found: list[ExperienceEvidence] = []
        score = 0.0
        if task.assessable:
            for entry, passage, candidate in evidence:
                credit = task_match_score(task, candidate, threshold, partial_credit)
                if credit <= 0:
                    continue
                score = max(score, credit)
                if not any(
                    item.entry_id == entry.id and item.text == passage for item in found
                ):
                    found.append(
                        ExperienceEvidence(
                            text=passage,
                            source=entry.source,
                            entry_id=entry.id,
                            entry=entry.label,
                        )
                    )
                if credit == 1 and entry.source == "professional":
                    relevant_roles.add(entry.id)
        reason = None
        if not task.assessable:
            reason = (
                "No specific responsibility object could be "
                "identified; generic action words are not scored."
            )
        elif 0 < score < 1:
            reason = (
                "Relevant collaboration is demonstrated, but the "
                "specified collaborator groups are not fully "
                "evidenced."
            )
        elif task.action == "build" and task.topics == frozenset({"software_code"}):
            reason = (
                "Implementation evidence is assessed; adjectives "
                "such as clean and maintainable do not verify code "
                "quality."
            )
        results.append(
            ResponsibilityAssessment(
                id=f"responsibility-{len(results)}",
                text=task.text,
                action=task.action,
                topics=sorted(task.topics),
                skills=sorted(task.skills),
                assessable=task.assessable,
                matched=score == 1,
                match_level="unknown"
                if not task.assessable
                else "matched"
                if score == 1
                else "partial"
                if score
                else "unmatched",
                match_score=score * 100 if task.assessable else None,
                evidence=found,
                reason=reason,
            )
        )
    return results, relevant_roles
