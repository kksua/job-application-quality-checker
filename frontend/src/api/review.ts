import { API_BASE_URL } from "./base";
import type { AnalysisResponse } from "../types/analysis";

export type ReviewIssues = Pick<AnalysisResponse,
  "vague_phrases" | "repeated_words" | "repetition_warnings" | "bullet_issues" |
  "bullet_evidence" | "ats_issues" | "contact_issues">;

// Only writing feedback enters the live panel; scores require an explicit re-run.
export function reviewIssues(result: ReviewIssues): ReviewIssues {
  return {
    vague_phrases: result.vague_phrases,
    repeated_words: result.repeated_words,
    repetition_warnings: result.repetition_warnings,
    bullet_issues: result.bullet_issues,
    bullet_evidence: result.bullet_evidence,
    ats_issues: result.ats_issues,
    contact_issues: result.contact_issues,
  };
}

export async function reviewCvText(cvText: string, signal: AbortSignal): Promise<ReviewIssues> {
  const response = await fetch(`${API_BASE_URL}/api/analysis/review`, {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({cv_text:cvText}),
    signal,
  });
  if (!response.ok) throw new Error("Suggestions could not refresh. Try re-running the analysis.");
  return reviewIssues(await response.json() as ReviewIssues);
}
