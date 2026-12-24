export type Severity = "low" | "medium" | "high";

export interface BulletIssue {
  bullet: string;
  issues: string[];
}

export interface AtsIssue {
  category: string;
  severity: Severity;
  message: string;
  passages?: string[];
}

export interface CriterionScore {
  score: number | null;
  weight: number;
}

export interface ScoreBreakdown {
  technical_skills: CriterionScore;
  experience_relevance: CriterionScore;
  role_alignment: CriterionScore;
  education_qualifications: CriterionScore;
  location_eligibility: CriterionScore;
}

export interface AnalysisResponse {
  /** Original baseline retained locally and in saved CV JSON after a re-run. */
  original_analysis?: AnalysisResponse;
  matching_skills: string[];
  missing_skills: string[];
  vague_phrases: string[];
  repeated_words: Record<string, number>;
  repetition_warnings?: RepetitionWarning[];
  bullet_issues: BulletIssue[];
  bullet_evidence?: {bullet:string;quantification:"outcome"|"scope"|"none";evidence:{text:string;kind:"outcome"|"scope"}[]}[];
  ats_readiness_score: number;
  ats_issues: AtsIssue[];
  contact_issues?: AtsIssue[];
  ats_passed_checks: string[];
  match_score: number;
  score_breakdown: ScoreBreakdown;
}

export interface RepetitionWarning {
  id:string;
  kind:"keyword_stuffing"|"action_verb"|"generic_phrase"|"duplicate_content";
  classification:"optional_wording"|"possible_duplication";
  scope:"passage"|"experience_entry"|"cv";
  term:string;
  count:number;
  passages:{id:string;text:string;section:string;entry:string|null;line:number;end_line:number}[];
  explanation:string;
  suggestion:string;
}

export interface TailoringResponse {
  headline: string;
  summary: string;
}

export interface BulletRewriteResponse {
  rewrittenBullet: string;
}
