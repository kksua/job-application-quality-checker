import { useState, useEffect } from "react";
import { analyseTextApplication } from "./api/analysis";
import { getUsage } from "./api/usage";
import type { AnalysisResponse } from "./types/analysis";

export function Allowance() {
  const [usage, setUsage] = useState<Awaited<ReturnType<typeof getUsage>>>();
  useEffect(() => {
    let active = true;
    const refresh = () =>
      getUsage()
        .then((data) => {
          if (active) setUsage(data);
        })
        .catch(() => {
          if (active) setUsage({ available: false, remaining: 0, limit: 0 });
        });
    void refresh();
    window.addEventListener("ai-usage", refresh);
    return () => {
      active = false;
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
  onScore,
  disabled,
}: {
  original: AnalysisResponse;
  jobDescription: string;
  readPreview: () => string;
  onScore: (score: number) => void;
  disabled?: boolean;
}) {
  const [result, setResult] = useState<AnalysisResponse>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function compare() {
    setError("");
    setBusy(true);
    try {
      const cvText = readPreview();
      if (cvText.trim().length < 20)
        throw new Error("Add more text to your preview before comparing.");
      const updated = await analyseTextApplication({ cvText, jobDescription });
      setResult(updated);
      onScore(updated.match_score);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not compare scores.");
    } finally {
      setBusy(false);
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
    <section className="review panel-v2">
      <h2>Compare your edits</h2>
      <p>
        Check the visible CV against the original job description. This uses no
        AI requests.
      </p>
      <button disabled={busy || disabled} onClick={compare}>
        {busy ? "Comparing…" : "Reanalyse CV"}
      </button>
      {error && <p role="alert">{error}</p>}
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
    </section>
  );
}
