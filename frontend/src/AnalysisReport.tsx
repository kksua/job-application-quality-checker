import type { AnalysisResponse } from "./types/analysis";

function Meter({ value }: { value: number }) {
  return (
    <span className="meter" aria-hidden="true">
      <span style={{ width: value + "%" }} />
    </span>
  );
}

function Metric({
  label,
  value,
  percent = false,
  green = false,
}: {
  label: string;
  value: number;
  percent?: boolean;
  green?: boolean;
}) {
  return (
    <article className={"report-stat" + (green ? " green" : "")}>
      <strong>{percent ? value + "%" : value}</strong>
      {percent && <Meter value={value} />}
      <span>{label}</span>
    </article>
  );
}

export function AnalysisReport({
  result: r,
  onRun,
}: {
  result: AnalysisResponse;
  onRun: () => void;
}) {
  const breakdown = r.score_breakdown;
  const criteria = [
    { label: "Technical Skills", value: breakdown.technical_skills },
    { label: "Experience Relevance", value: breakdown.experience_relevance },
    { label: "Role Alignment", value: breakdown.role_alignment },
    {
      label: "Education & Qualifications",
      value: breakdown.education_qualifications,
    },
    { label: "Location & Eligibility", value: breakdown.location_eligibility },
  ];
  const repeated = Object.entries(r.repeated_words).sort((a, b) => b[1] - a[1]);
  const issues = [
    {
      name: "Repeated words",
      hint: "Vary overused words",
      count: repeated.length,
      details: repeated.map(([word, count]) => (
        <li key={word}>
          {word} · {count} times
        </li>
      )),
    },
    {
      name: "Bullet issues",
      hint: "Check action verbs and outcomes",
      count: r.bullet_issues.length,
      details: r.bullet_issues.map((item, i) => (
        <li key={i}>
          <strong>{item.bullet}</strong>
          {item.issues.map((issue) => (
            <p key={issue}>{issue}</p>
          ))}
        </li>
      )),
    },
    {
      name: "ATS issues",
      hint: "Review structure and missing details",
      count: r.ats_issues.length,
      details: r.ats_issues.map((issue, i) => (
        <li key={i}>
          <strong>
            {issue.category} · {issue.severity}
          </strong>
          <p>{issue.message}</p>
        </li>
      )),
    },
    {
      name: "Vague phrases",
      hint: "Replace general claims with specifics",
      count: r.vague_phrases.length,
      details: r.vague_phrases.map((phrase) => <li key={phrase}>{phrase}</li>),
    },
  ].sort((a, b) => b.count - a.count);
  const verdict =
    r.match_score >= 80
      ? "Strong match."
      : r.match_score >= 60
        ? "Good match."
        : "Room to improve.";
  return (
    <div className="report">
      <div className="report-top">
        <div>
          <p className="kicker">Analysis complete</p>
          <h2>
            {verdict} <span>{r.match_score}%</span> job match.
          </h2>
        </div>
        <div className="report-buttons">
          <button onClick={onRun}>Re-run</button>
        </div>
      </div>
      <div className="report-stats">
        <Metric label="Job match" value={r.match_score} percent />
        <Metric
          label="ATS readiness"
          value={r.ats_readiness_score}
          percent
          green
        />
        <Metric label="Matched Skills" value={r.matching_skills.length} />
        <Metric
          label="Missing skills"
          value={r.missing_skills.length}
          green={!r.missing_skills.length}
        />
      </div>
      <div className="report-details">
        <section>
          <h3>How the score was built</h3>
          {criteria.map(({ label, value }) =>
            value.score === null ? (
              <p className="unscored" key={label}>
                <span>{label}</span> ({value.weight}%) ·{" "}
                <span>Not enough information</span>
              </p>
            ) : (
              <div
                className={
                  "report-criterion" + (value.score < 60 ? " weak" : "")
                }
                key={label}
              >
                <div>
                  <strong>{label}</strong>
                  <small>Weight {value.weight}%</small>
                </div>
                <Meter value={value.score} />
                <b>{value.score}%</b>
              </div>
            ),
          )}
        </section>
        <section>
          <h3>What to fix next</h3>
          {issues.map((item) => (
            <details
              className="finding"
              key={item.name}
              id={"fix-" + item.name.split(" ")[0]}
            >
              <summary>
                <b className={!item.count ? "passed" : ""}>{item.count}</b>
                <span>
                  {item.name}
                  <small>{item.count ? item.hint : "Passed"}</small>
                </span>
                <i aria-hidden="true">{item.count ? "Review" : "✓"}</i>
              </summary>
              {item.count ? (
                <ul>{item.details}</ul>
              ) : (
                <p>No {item.name.toLowerCase()} detected.</p>
              )}
            </details>
          ))}
          <details className="passed-listing">
            <summary>Passed checks ({r.ats_passed_checks.length})</summary>
            <ul>
              {r.ats_passed_checks.map((check) => (
                <li key={check}>{check}</li>
              ))}
            </ul>
          </details>
        </section>
      </div>
      {["Matched skills", "Missing skills"].map((name, i) => {
        const skills = i ? r.missing_skills : r.matching_skills;
        if (i && !skills.length) return null;
        return (
          <section
            className={"report-skills" + (i ? " absent" : "")}
            key={name}
          >
            <h3>{name}</h3>
            <div>
              {skills.length
                ? skills.map((skill) => <span key={skill}>{skill}</span>)
                : "No matching skills detected."}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function Suggestions({ result: r }: { result: AnalysisResponse }) {
  const [repeat] = Object.entries(r.repeated_words).sort((a, b) => b[1] - a[1]);
  const items = [
    repeat && {
      label: "Repeated word",
      text:
        "“" +
        repeat[0] +
        "” appears " +
        repeat[1] +
        " times. Check where another word would be clearer.",
      id: "Repeated",
    },
    r.bullet_issues[0] && {
      label: "Bullet",
      text: r.bullet_issues[0].issues[0],
      id: "Bullet",
    },
    r.ats_issues[0] && {
      label: "ATS",
      text: r.ats_issues[0].message,
      id: "ATS",
    },
    r.vague_phrases[0] && {
      label: "Vague phrase",
      text: "Make “" + r.vague_phrases[0] + "” more specific.",
      id: "Vague",
    },
  ]
    .filter(Boolean)
    .slice(0, 3);
  return items.length ? (
    <>
      <h3 className="kicker">Suggestions · {items.length}</h3>
      {items.map(
        (item) =>
          item && (
            <article className="tip" key={item.id}>
              <span>{item.label}</span>
              <p>{item.text}</p>
              <button
                onClick={() => {
                  const row = document.getElementById(
                    "fix-" + item.id,
                  ) as HTMLDetailsElement | null;
                  if (row) {
                    row.open = true;
                    row.scrollIntoView({ block: "center" });
                  }
                }}
              >
                Review
              </button>
            </article>
          ),
      )}
    </>
  ) : null;
}
