import { act, renderHook } from "@testing-library/react";
import { beforeEach, afterEach, expect, test, vi } from "vitest";
import { useLiveReview } from "./useLiveReview";
import { reviewCvText } from "./api/review";
import type { AnalysisResponse } from "./types/analysis";
vi.mock("./api/review",async importOriginal=>({...await importOriginal<typeof import("./api/review")>(),reviewCvText:vi.fn()}));
const original={match_score:60,ats_readiness_score:80,ats_issues:[],contact_issues:[],vague_phrases:[],repeated_words:{},repetition_warnings:[],bullet_issues:[{bullet:"Developed a dashboard.",issues:["Consider adding an outcome or scope detail, if supported"]}]} as unknown as AnalysisResponse;
beforeEach(()=>{vi.useFakeTimers();vi.mocked(reviewCvText).mockReset()});
afterEach(()=>{vi.useRealTimers()});

test("refreshes changed writing after a pause, keeps scores fixed and restores cached warnings on undo",async()=>{
  let text="Developer experience. Developed a dashboard.";
  const readText=()=>text;
  const improved={...original,match_score:99,ats_readiness_score:99,bullet_issues:[]};
  vi.mocked(reviewCvText).mockResolvedValue(improved);
  const {result,rerender}=renderHook(({draftKey})=>useLiveReview({analysis:original,draftKey,readText,enabled:true}),{initialProps:{draftKey:"initial"}});
  expect(reviewCvText).not.toHaveBeenCalled();
  text="Developer experience. Developed 12 dashboard components.";
  rerender({draftKey:"edited"});
  await act(()=>vi.advanceTimersByTimeAsync(599));
  expect(reviewCvText).not.toHaveBeenCalled();
  await act(()=>vi.advanceTimersByTimeAsync(1));
  expect(result.current.result?.bullet_issues).toEqual([]);
  expect(result.current.result?.match_score).toBe(60);
  expect(result.current.result?.ats_readiness_score).toBe(80);
  text="Developer experience. Developed a dashboard.";
  rerender({draftKey:"undo"});
  await act(()=>vi.advanceTimersByTimeAsync(0));
  expect(result.current.result?.bullet_issues).toEqual(original.bullet_issues);
  expect(reviewCvText).toHaveBeenCalledTimes(1);
});

test("aborts obsolete checks and ignores late replies while detecting new issues",async()=>{
  let text="Original CV content with development experience.";
  const readText=()=>text;
  let finish!:(value:AnalysisResponse)=>void;
  vi.mocked(reviewCvText).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}));
  const newIssues={...original,vague_phrases:["various tasks"]};
  vi.mocked(reviewCvText).mockResolvedValueOnce(newIssues);
  const {result,rerender}=renderHook(({draftKey})=>useLiveReview({analysis:original,draftKey,readText,enabled:true}),{initialProps:{draftKey:"initial"}});
  text="Intermediate edited CV content with experience.";
  rerender({draftKey:"intermediate"});
  await act(()=>vi.advanceTimersByTimeAsync(600));
  const oldSignal=vi.mocked(reviewCvText).mock.calls[0][1];
  text="Newest CV content mentions various tasks.";
  rerender({draftKey:"newest"});
  expect(oldSignal.aborted).toBe(true);
  await act(async()=>{finish({...original,bullet_issues:[]})});
  expect(result.current.result?.bullet_issues).toEqual(original.bullet_issues);
  await act(()=>vi.advanceTimersByTimeAsync(600));
  expect(result.current.result?.vague_phrases).toEqual(["various tasks"]);
});

test("waits for a ready PDF preview and skips checks for typography-only changes",async()=>{
  let text="Original PDF text with experience and projects.";
  const readText=()=>text;
  vi.mocked(reviewCvText).mockResolvedValue({...original,bullet_issues:[]});
  const {rerender}=renderHook(({draftKey,enabled})=>useLiveReview({analysis:original,draftKey,readText,enabled}),{initialProps:{draftKey:"initial",enabled:false}});
  rerender({draftKey:"initial",enabled:true});
  rerender({draftKey:"larger-heading",enabled:true});
  await act(()=>vi.advanceTimersByTimeAsync(600));
  expect(reviewCvText).not.toHaveBeenCalled();
  text="Changed PDF text resolving 18 reported defects.";
  rerender({draftKey:"pending-render",enabled:false});
  await act(()=>vi.advanceTimersByTimeAsync(600));
  expect(reviewCvText).not.toHaveBeenCalled();
  rerender({draftKey:"pending-render",enabled:true});
  await act(()=>vi.advanceTimersByTimeAsync(600));
  expect(reviewCvText).toHaveBeenCalledWith(text,expect.any(AbortSignal));
});

test("refreshes a reopened edited draft rather than restoring outdated saved warnings",async()=>{
  vi.mocked(reviewCvText).mockResolvedValue({...original,bullet_issues:[]});
  const {result}=renderHook(()=>useLiveReview({analysis:original,draftKey:"restored",readText:()=>"Restored edited CV with 12 reusable components.",enabled:true,reviewInitial:true}));
  await act(()=>vi.advanceTimersByTimeAsync(600));
  expect(reviewCvText).toHaveBeenCalledTimes(1);
  expect(result.current.result?.bullet_issues).toEqual([]);
});
