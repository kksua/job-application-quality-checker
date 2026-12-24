import {test,expect} from "vitest";
import {splitAnalysisIssues} from "./analysisCategories";
import type {AnalysisResponse} from "./types/analysis";

test("phone advice in older saved analyses moves to Contact details without duplication",()=>{
  const phone={category:"contact",severity:"medium" as const,message:"No phone number was detected."};
  const email={category:"contact",severity:"high" as const,message:"No email address was detected."};
  const input={ats_issues:[phone,email]} as AnalysisResponse;
  const grouped=splitAnalysisIssues(input);
  expect(grouped.ats).toEqual([email]);
  expect(grouped.contact).toEqual([{category:"phone",severity:"low",message:"Phone number not provided (optional)."}]);
  expect(splitAnalysisIssues({...input,contact_issues:grouped.contact}).contact).toHaveLength(1);
});
