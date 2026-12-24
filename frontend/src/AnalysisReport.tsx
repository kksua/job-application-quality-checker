import {splitAnalysisIssues} from "./analysisCategories";
import {reviewSuggestionGroup,type SuggestionGroup,type CvHighlightRequest} from "./workspaceEvents";
import {RepetitionNote} from "./RepetitionNote";
import {HighlightCvButton} from "./HighlightCvButton";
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
  updated = false,
  review,
}: {
  result: AnalysisResponse;
  onRun: () => void;
  updated?: boolean;
  review?: AnalysisResponse;
}) {
  const breakdown = r.score_breakdown;
  const checks=review??r;
  const {ats,contact}=splitAnalysisIssues(checks);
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
  const repetition=checks.repetition_warnings??[];
  const issues: {name:string;hint:string;count:number;group:SuggestionGroup}[] = [
    ...(checks.repetition_warnings!==undefined?[{name:"Repetition review",hint:"Optional wording and possible duplicated content",count:repetition.length,group:"repetition" as const}]:[]),
    {name:"Bullet issues",hint:"Check action verbs and outcomes",count:checks.bullet_issues.length,group:"bullet"},
    {name:"ATS issues",hint:"Review structure and missing details",count:ats.length,group:"ats"},
    {name:"Vague phrases",hint:"Replace general claims with specifics",count:checks.vague_phrases.length,group:"vague"},
    {name:"Contact details",hint:"Low priority · Optional contact information",count:contact.length,group:"contact"},
  ];
  issues.sort((a,b)=>Number(a.group==="contact")-Number(b.group==="contact")||b.count-a.count);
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
          <p className="kicker">{updated ? "Updated analysis" : "Analysis complete"}</p>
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
            <div className="finding" key={item.name} id={"fix-"+item.group}>
              <div className="finding-summary">
                <b className={!item.count?"passed":""}>{item.count}</b>
                <span>{item.name}<small>{item.count?item.hint:"Passed"}</small></span>
                {item.count?<button type="button" className="finding-review" aria-label={`Review ${item.name.toLowerCase()}`} onClick={()=>reviewSuggestionGroup(item.group)}>Review</button>:<i aria-label="Passed">✓</i>}
              </div>
            </div>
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
  const repetition=r.repetition_warnings??[];
  const {ats,contact}=splitAnalysisIssues(r);
  const groupedBullets=new Map<string,string[]>();
  for(const item of r.bullet_issues){for(const issue of item.issues){
    const group=groupedBullets.get(issue)??[];group.push(item.bullet);groupedBullets.set(issue,group);
  }}
  const atsSection=(message:string)=>/email|phone|contact|name/i.test(message)?"header"
    :/skills/i.test(message)?"skills":/education/i.test(message)?"education"
    :/experience/i.test(message)?"experience":/summary|profile/i.test(message)?"profile":undefined;
  const items: ({id:string;group:SuggestionGroup;category:string;label:string;message:string;count?:number;target?:string}&Omit<CvHighlightRequest,"text">)[] = [
    ...Array.from(groupedBullets,([message,texts],index)=>({id:`bullet-${index}`,group:"bullet" as const,category:"Bullet",label:"Bullet",message,texts,mode:"bullets" as const,count:texts.length})),
    ...ats.map((issue,index)=>({id:`ats-${index}`,group:"ats" as const,category:"ATS",label:"ATS",message:issue.message,texts:issue.passages,section:atsSection(issue.message),mode:"text" as const})),
    ...r.vague_phrases.map((phrase,index)=>({id:`vague-${index}`,group:"vague" as const,category:"Vague",label:"Vague phrase",message:phrase,target:phrase,mode:"text" as const})),
    ...contact.map((issue,index)=>({id:`contact-${index}`,group:"contact" as const,category:"Contact",label:"Contact details",message:issue.message,section:"header",mode:"text" as const})),
  ];
  return items.length||repetition.length||r.repetition_warnings===undefined ? (
    <>
      {r.repetition_warnings===undefined&&<p className="repetition-help">Re-run analysis for context-aware repetition checks.</p>}
      {repetition.map(warning=><RepetitionNote key={warning.id} warning={warning}/>)}
      {items.map(
        (item) =>
          item && (
            <article className="tip" data-suggestion-group={item.group} data-category={item.category} key={item.id}>
              <div className="note-header"><span className="note-category">{item.label}</span>
                <HighlightCvButton label={item.label} text={item.target} texts={item.texts} mode={item.mode} section={item.section}/>
              </div>
              <p>{item.message}</p>{item.group==="contact"&&<small className="suggestion-count">Low priority</small>}{item.count!==undefined&&<small className="suggestion-count">{item.count} {item.count===1?"bullet":"bullets"}</small>}
            </article>
          ),
      )}
    </>
  ) : <p className="workspace-no-notes">No priority issues found. You can still refine your CV with Emma.</p>;
}
