import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ScoreReview } from "./ScoreReview";
import { analyseTextApplication } from "./api/analysis";
import type { AnalysisResponse } from "./types/analysis";

vi.mock("./api/analysis", () => ({ analyseTextApplication: vi.fn() }));

test("Compare shows score changes and Re-run analyses the latest visible edit", async()=>{
  const original = {match_score:70,ats_readiness_score:80,matching_skills:["React"],missing_skills:["Python"]} as AnalysisResponse;
  vi.mocked(analyseTextApplication).mockResolvedValueOnce({...original,match_score:74})
    .mockResolvedValueOnce({...original,match_score:78});
  const onScore=vi.fn();
  const onReanalyse=vi.fn();
  let visible="Developer with React experience and testing skills.";
  render(<ScoreReview original={original} jobDescription="React developer" readPreview={()=>visible} onScore={onScore} onReanalyse={onReanalyse}/>);
  expect(screen.queryByRole("region",{name:"CV score comparison"})).not.toBeInTheDocument();
  const compare=screen.getByRole("button",{name:"Compare results"});
  fireEvent.click(compare);
  expect(await screen.findByText("+4")).toBeVisible();
  expect(onScore).toHaveBeenLastCalledWith(74);
  expect(onReanalyse).not.toHaveBeenCalled();
  expect(screen.queryByText(/This uses no AI requests/)).not.toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole("region",{name:"CV score comparison"}),{key:"Escape"});
  expect(compare).toHaveFocus();
  expect(compare).toHaveAttribute("aria-expanded","false");
  fireEvent.click(compare);
  expect(analyseTextApplication).toHaveBeenCalledTimes(1);
  visible="Developer with React, Python and automated testing experience.";
  fireEvent.click(screen.getByRole("button",{name:"Re-run analysis"}));
  await waitFor(()=>expect(onScore).toHaveBeenLastCalledWith(78));
  expect(onReanalyse).toHaveBeenCalledWith(expect.objectContaining({match_score:78}));
  expect(screen.queryByRole("region",{name:"CV score comparison"})).not.toBeInTheDocument();
  fireEvent.click(compare);
  expect(screen.getByText("+8")).toBeVisible();
  expect(analyseTextApplication).toHaveBeenLastCalledWith({cvText:visible,jobDescription:"React developer"});
});

test("a failed re-run leaves the editor in place and shows its error", async()=>{
  const original = {match_score:70,ats_readiness_score:80,matching_skills:[],missing_skills:[]} as unknown as AnalysisResponse;
  vi.mocked(analyseTextApplication).mockRejectedValueOnce(new Error("Analysis is temporarily unavailable."));
  const onReanalyse=vi.fn();
  render(<ScoreReview original={original} jobDescription="React developer" readPreview={()=>"Developer with React and Python experience."} onScore={vi.fn()} onReanalyse={onReanalyse}/>);
  fireEvent.click(screen.getByRole("button",{name:"Re-run analysis"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("Analysis is temporarily unavailable.");
  expect(onReanalyse).not.toHaveBeenCalled();
  expect(screen.queryByRole("region",{name:"CV score comparison"})).not.toBeInTheDocument();
});
