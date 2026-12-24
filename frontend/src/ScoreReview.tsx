import { useState, useEffect, useId, useRef } from "react";
import { analyseTextApplication } from "./api/analysis";
import { getUsage } from "./api/usage";
import type { AnalysisResponse } from "./types/analysis";

export function Allowance() {
  const [usage, setUsage] = useState<Awaited<ReturnType<typeof getUsage>>>();
  useEffect(() => {
    let revision = 0;
    const refresh = () => {
      const id = ++revision;
      return getUsage()
        .then((data) => {
          if (id === revision) setUsage(data);
        })
        .catch(() => {
          if (id === revision)
            setUsage({ available: false, remaining: 0, limit: 0 });
        });
    };
    void refresh();
    window.addEventListener("ai-usage", refresh);
    return () => {
      revision++;
      window.removeEventListener("ai-usage", refresh);
    };
  }, []);
  return (
    <p className="allowance" role="status">
      {!usage
        ? "Checking AI allowance…"
        : usage.available
          ? `${usage.remaining} of ${usage.limit} AI requests left today · Resets at midnight UTC`
          : "AI is unavailable. Analysis, manual editing and PDF export still work."}
    </p>
  );
}

export function ScoreReview({
  original,
  jobDescription,
  readPreview,
  savedScore,
  onScore,
  onReanalyse,
  disabled,
}: {
  original: AnalysisResponse;
  jobDescription: string;
  readPreview: () => string;
  savedScore?: number;
  onScore: (score: number) => void;
  onReanalyse?: (result: AnalysisResponse) => void;
  disabled?: boolean;
}) {
  const [result, setResult] = useState<AnalysisResponse>();
  const [open, setOpen] = useState(false);
  const comparisonId = useId();
  const comparisonHeading = useRef<HTMLHeadingElement>(null);
  const compareToggle = useRef<HTMLButtonElement>(null);
  function closeComparison() { setOpen(false); compareToggle.current?.focus({preventScroll:true}); }
  useEffect(() => { if (open) comparisonHeading.current?.focus({preventScroll:true}); }, [open]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  useEffect(() => {active.current = true; return () => {active.current = false;};}, []);
  async function compare(publish = false) {
    setError("");
    setBusy(true);
    try {
      const cvText = readPreview();
      if (cvText.trim().length < 20)
        throw new Error("Add more text to your preview before comparing.");
      const updated = await analyseTextApplication({ cvText, jobDescription });
      if (!active.current) return;
      setResult(updated);
      onScore(updated.match_score);
      if (publish) onReanalyse?.(updated);
    } catch (e) {
      if (active.current) setError(e instanceof Error ? e.message : "Could not analyse this CV.");
    } finally {
      if (active.current) setBusy(false);
    }
  }
  const rows: [string, number, number][] = result
    ? [
        ["Job match (%)", original.match_score, result.match_score],
        [
          "ATS readiness (%)",
          original.ats_readiness_score,
          result.ats_readiness_score,
        ],
        [
          "Matched skills",
          original.matching_skills.length,
          result.matching_skills.length,
        ],
        [
          "Missing skills",
          original.missing_skills.length,
          result.missing_skills.length,
        ],
      ]
    : [];
  return (
    <div className="cv-canvas-review">
      <div className="cv-canvas-actions" role="group" aria-label="CV comparison actions">
        <button ref={compareToggle} type="button" aria-expanded={open} aria-controls={comparisonId} disabled={busy || disabled} onClick={() => {
          setOpen(!open);
          if (!open && !result) void compare();
        }}>Compare results</button>
        <button type="button" className="primary" disabled={busy || disabled} onClick={() => {setOpen(false); void compare(true)}}>
          {busy ? "Re-running…" : "Re-run analysis"}
        </button>
      </div>
      {!open && error && <p className="cv-analysis-error" role="alert">{error}</p>}
      {open && <section id={comparisonId} className="cv-comparison-panel" aria-label="CV score comparison" onKeyDown={event => {
        if(event.key === "Escape") { event.stopPropagation(); closeComparison(); }
      }}>
      <div className="cv-comparison-heading"><h3 ref={comparisonHeading} tabIndex={-1}>Compare your edits</h3>
        <button type="button" aria-label="Close CV comparison" onClick={closeComparison}>×</button>
      </div>
      <p>
        Compare your edited CV results with the original analysis for this job description.
      </p>
      {busy && <p role="status">Re-running analysis…</p>}
      {error && <p role="alert">{error}</p>}
      {!result && savedScore !== undefined && (
        <p>Latest edited match · {savedScore}%</p>
      )}
      {result && (
        <table>
          <thead>
            <tr>
              <th>Metric</th>
              <th>Original</th>
              <th>Edited</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, old, value]) => (
              <tr key={label}>
                <th>{label}</th>
                <td>{old}</td>
                <td>{value}</td>
                <td>
                  {value > old ? "+" : ""}
                  {value - old}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>}
    </div>
  );
}
