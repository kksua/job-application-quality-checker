"""Classify quantities as scope or outcomes without treating dates as results."""

import re
from typing import Literal, TypedDict

QuantificationKind = Literal["outcome", "scope", "none"]


class QuantifiedEvidence(TypedDict):
    text: str
    kind: Literal["outcome", "scope"]


NUMBER = r"(?<![\w.])(?:\d{1,3}(?:[ ,]\d{3})+|\d+)(?:[.,]\d+)?"
DURATION = r"(?:milliseconds?|seconds?|minutes?|hours?|days?|weeks?|months?|years?|ms)"
COUNT_HEAD = (
    r"(?:layout\s+issues?|(?:automated|unit|integration|regression)\s+tests?|"
    r"customers?|clients?|users?|components?|tests?|defects?|issues?|workflows?|"
    r"screens?|questions?|tickets?|requests?|records?|rows?|reports?|pages?|"
    r"dashboards?|endpoints?|apis?|features?|projects?|teams?|people|"
    r"products?|applications?|services?|servers?|scripts?|automations?|cases?|queries?)"
)
COUNT_MODIFIER = (
    r"(?:reusable|responsive|accessible|custom|new|existing|shared|UI|React|Python|"
    r"API|automated|manual|regression|integration|unit|end-to-end|test|customer-facing|"
    r"enterprise|international|paying|active|unique|monthly|daily|concurrent|"
    r"support|booking|database|data|production|critical|internal|external|reported|CI/CD)"
)
COUNTS = rf"(?:{COUNT_MODIFIER}\s+){{0,3}}{COUNT_HEAD}"
UNIT = rf"(?:%|percent|{DURATION}|{COUNTS})"
RANGE = re.compile(
    rf"\bfrom\s+{NUMBER}(?:\s*{UNIT})?\s*(?:to|[–—-])\s*"
    rf"{NUMBER}(?:\s*{UNIT})?(?:\s+per\s+{DURATION})?",
    re.I,
)
QUANTITY = re.compile(rf"{NUMBER}\s*(?:{UNIT})(?!\w)", re.I)
MONEY = re.compile(rf"(?:[$€£]\s*{NUMBER}|{NUMBER}\s*(?:USD|EUR|GBP)\b)", re.I)
MULTIPLIER = re.compile(rf"{NUMBER}\s*[x×](?!\w)", re.I)
METRIC = re.compile(
    r"\b(?:coverage|accuracy|precision|recall|latency|response time|load time|"
    r"processing time|duration|satisfaction|F1|conversion|throughput)\b",
    re.I,
)
OUTCOME_VERB = (
    r"reduc\w*|improv\w*|increas\w*|decreas\w*|cut|saved?|saving|"
    r"accelerat\w*|boost\w*|fix(?:ed|ing)?|resolv\w*|eliminat\w*|"
    r"prevent\w*|remov\w*|shorten\w*|rais\w*|lower\w*|achiev\w*|reach\w*"
)
VERBS = re.compile(
    rf"\b(?:{OUTCOME_VERB}|built|developed|added|created|managed|supported|"
    r"reviewed|maintained|tested|handled|delivered|designed|implemented|automated)\b",
    re.I,
)
OUTCOME = re.compile(rf"^(?:{OUTCOME_VERB})$", re.I)
COMPLETED_RESULT = re.compile(
    r"^\s+(?:(?:were|was|have been|has been)\s+)?"
    r"(?:(?:successfully|fully)\s+)?"
    r"(?:resolved|fixed|removed|eliminated|corrected|closed|prevented|repaired)\b",
    re.I,
)
DATE = re.compile(
    r"\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|"
    r"\d{1,2}/\d{4})\b"
)


def quantified_evidence(text: str) -> list[QuantifiedEvidence]:
    value = DATE.sub(lambda match: " " * len(match.group()), text)
    evidence: list[QuantifiedEvidence] = []
    covered: list[tuple[int, int]] = []
    for match in RANGE.finditer(value):
        if re.fullmatch(
            r"from\s+(?:19|20)\d{2}\s*(?:to|[–—-])\s*(?:19|20)\d{2}\s*",
            match.group(),
            re.I,
        ):
            continue
        context = value[max(0, match.start() - 70) : match.end() + 25]
        if (
            re.search(UNIT, match.group(), re.I)
            or re.search(COUNTS, context, re.I)
            or METRIC.search(context)
        ):
            evidence.append(
                {"text": text[match.start() : match.end()], "kind": "outcome"}
            )
            covered.append(match.span())
    for pattern in (QUANTITY, MONEY, MULTIPLIER):
        for match in pattern.finditer(value):
            if any(
                start <= match.start() and match.end() <= end for start, end in covered
            ):
                continue
            prefix = value[max(0, match.start() - 90) : match.start()]
            verbs = list(VERBS.finditer(prefix))
            outcome = bool(verbs and OUTCOME.fullmatch(verbs[-1].group()))
            if pattern is QUANTITY and COMPLETED_RESULT.match(value[match.end() :]):
                outcome = True
            if pattern is MULTIPLIER or (
                METRIC.search(prefix[-50:])
                and not re.search(COUNTS, match.group(), re.I)
            ):
                outcome = True
            evidence.append(
                {
                    "text": text[match.start() : match.end()],
                    "kind": "outcome" if outcome else "scope",
                }
            )
            covered.append(match.span())
    return evidence


def classify_quantification(text: str) -> QuantificationKind:
    evidence = quantified_evidence(text)
    if any(item["kind"] == "outcome" for item in evidence):
        return "outcome"
    return "scope" if evidence else "none"
