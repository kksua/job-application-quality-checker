import type {AnalysisResponse,AtsIssue} from "./types/analysis";

export function splitAnalysisIssues(result:AnalysisResponse) {
  const legacyPhone=result.ats_issues.filter(issue=>/\bphone\b/i.test(issue.message));
  const ats=result.ats_issues.filter(issue=>!legacyPhone.includes(issue));
  const contact:AtsIssue[]=[...(result.contact_issues??[])];
  if(legacyPhone.length&&!contact.some(issue=>issue.category==="phone"||/\bphone\b/i.test(issue.message))){
    contact.push({category:"phone",severity:"low",message:"Phone number not provided (optional)."});
  }
  return {ats,contact};
}
