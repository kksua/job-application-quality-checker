import {render,screen,waitFor,within} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {test,expect,vi} from "vitest";
import {Suggestions,AnalysisReport} from "./AnalysisReport";
import {EditorWorkspace} from "./EditorWorkspace";
import type {AnalysisResponse,RepetitionWarning} from "./types/analysis";

const criterion={score:80,weight:1};
const result:AnalysisResponse={repeated_words:{React:4},repetition_warnings:[],bullet_issues:[],ats_issues:[],vague_phrases:[],matching_skills:[],missing_skills:[],ats_readiness_score:80,ats_passed_checks:[],match_score:80,score_breakdown:{technical_skills:criterion,experience_relevance:criterion,role_alignment:criterion,education_qualifications:criterion,location_eligibility:criterion}};
const passages=["Developed React interfaces.","Developed Python APIs.","Developed regression tests."].map((text,index)=>({id:`p-${index}`,text,section:"experience",entry:"Developer | Example",line:index+3,end_line:index+3}));
const warning:RepetitionWarning={id:"verb-developed",kind:"action_verb",classification:"optional_wording",scope:"experience_entry",term:"developed",count:3,passages,explanation:"The same verb opens three bullets in this entry.",suggestion:"Use a more specific verb only where accurate. Keep the original if it best reflects your contribution."};

function editor(analysis:AnalysisResponse){return render(<EditorWorkspace tools={null} suggestions={<Suggestions result={analysis}/>} assistant={null} saveControls={null} onToolsHost={vi.fn()} onExportHost={vi.fn()}>
 <article className="cv-preview-page"><ul>{passages.slice(0,2).map(p=><li key={p.id}><span className="cv-preview-editable">{p.text}</span></li>)}</ul></article>
 <article className="cv-preview-page"><span className="cv-preview-editable">{passages[2].text}</span><div data-section="skills"><span className="cv-preview-editable">React, Python</span></div></article>
 </EditorWorkspace>)}

test("legitimate technical mentions and legacy frequency-only counts are not repetition warnings",()=>{
 const {container}=editor(result);
 expect(container.querySelector(".repetition-note")).toBeNull();
 expect(screen.queryByRole("button",{name:/Highlight.*React/})).toBeNull();
 expect(screen.queryByText(/appears 4 times/)).toBeNull();
});

test("compact warnings omit passages and explanations while retaining targeted highlights",async()=>{
 const person=userEvent.setup();const {container}=editor({...result,repetition_warnings:[warning]});
 const note=container.querySelector(".repetition-note") as HTMLElement;
 expect(within(note).getByText(/3 mentions/)).toBeInTheDocument();
 expect(within(note).getByText("Optional wording improvement")).toBeInTheDocument();
 expect(within(note).queryAllByText(/Source line/)).toHaveLength(0);
 expect(note.querySelector("blockquote")).toBeNull();
 expect(within(note).queryByText(warning.suggestion)).toBeNull();
 expect(within(note).queryByText(warning.explanation)).toBeNull();
 expect(note.querySelector("details")).toBeNull();
 await person.click(screen.getByRole("button",{name:"Highlight Action verb: developed in CV"}));
 await waitFor(()=>expect(container.querySelectorAll("[data-suggestion-highlight]")).toHaveLength(3));
 expect(container.querySelector('[data-section="skills"] span')).not.toHaveAttribute("data-suggestion-highlight");
 await person.click(screen.getByRole("button",{name:"Clear CV highlights"}));
 expect(container.querySelectorAll("[data-suggestion-highlight]")).toHaveLength(0);
});

test("duplicate-content warnings distinguish possible duplication without listing source passages",()=>{
 const duplicate:RepetitionWarning={...warning,id:"duplicate-1",kind:"duplicate_content",classification:"possible_duplication",scope:"cv",term:passages[0].text,count:2,passages:[passages[0],{...passages[0],id:"p-copy",entry:"Developer | Another company",line:20,end_line:20}],explanation:"These passages are identical but may describe legitimate similar work.",suggestion:"Ask whether each can describe a distinct contribution. Neither is deleted automatically."};
 const {container}=editor({...result,repetition_warnings:[duplicate]});
 const note=container.querySelector(".repetition-note") as HTMLElement;
 expect(within(note).getByText(/2 passages/)).toBeInTheDocument();
 expect(within(note).getByText("Review possible duplicated content")).toBeInTheDocument();
 expect(within(note).queryByText(/Another company/)).toBeNull();
 expect(within(note).queryByRole("button",{name:/delete|apply/i})).toBeNull();
 expect(within(note).queryByText("Optional wording improvement")).toBeNull();
});

test("all contextual warnings are available, without the old three-card limit",()=>{
 const warnings=Array.from({length:5},(_,index)=>({...warning,id:`warning-${index}`}));
 const {container}=editor({...result,repetition_warnings:warnings});
 expect(container.querySelectorAll(".repetition-note")).toHaveLength(5);
 expect(screen.queryByText(/do not change your job-match score/)).toBeNull();
});

test("report Review opens the matching suggestion list and highlights all its CV locations",async()=>{
 const person=userEvent.setup();
 const analysis:AnalysisResponse={...result,repetition_warnings:[warning],
  bullet_issues:[{bullet:passages[0].text,issues:["Missing measurable impact"]},{bullet:passages[1].text,issues:["Missing measurable impact","Use a more specific opening verb"]}],
  ats_issues:[{category:"headings",severity:"medium",message:"No clearly labelled Skills section"},{category:"contact",severity:"low",message:"No phone number detected"}],
 };
 const {container}=render(<><AnalysisReport result={analysis} onRun={vi.fn()}/>
  <EditorWorkspace tools={null} suggestions={<Suggestions result={analysis}/>} assistant={null} saveControls={null} onToolsHost={vi.fn()} onExportHost={vi.fn()}>
   <article className="cv-preview-page"><header className="cv-preview-header">Candidate</header>
    <ul>{passages.map(p=><li key={p.id}><span className="cv-preview-editable">{p.text}</span></li>)}</ul>
    <div data-section="skills">React</div></article>
  </EditorWorkspace></>);
 expect(container.querySelector("details.finding")).toBeNull();
 expect(container.querySelectorAll('[data-suggestion-group="ats"]')).toHaveLength(1);
 expect(container.querySelectorAll('[data-suggestion-group="contact"]')).toHaveLength(1);
 expect(container.querySelectorAll('[data-suggestion-group="bullet"]')).toHaveLength(2);
 await person.click(screen.getByRole("button",{name:"Close suggestions panel"}));
 await person.click(screen.getByRole("button",{name:"Review bullet issues"}));
 await waitFor(()=>expect(container.querySelectorAll("[data-suggestion-highlight]")).toHaveLength(2));
 expect(container.querySelector('[data-active-suggestion="true"]')).toHaveAttribute("data-suggestion-group","bullet");
 expect(screen.getByRole("button",{name:"Close suggestions"})).toHaveAttribute("aria-expanded","true");
 expect(container.querySelector("[data-suggestion-highlight]")).toHaveTextContent(passages[0].text);
 const selected=container.querySelector('[data-active-suggestion="true"]') as HTMLElement;
 expect(within(selected).getByRole("button")).toHaveFocus();
 await person.click(within(selected).getByRole("button"));
 await waitFor(()=>expect(container.querySelectorAll("[data-suggestion-highlight]")).toHaveLength(2));
 await person.click(screen.getByRole("button",{name:"Review ats issues"}));
 await waitFor(()=>expect(container.querySelector('[data-section="skills"]')).toHaveAttribute("data-suggestion-highlight","true"));
 expect(container.querySelector('[data-active-suggestion="true"]')).toHaveAttribute("data-suggestion-group","ats");
 await person.click(screen.getByRole("button",{name:"Review contact details"}));
 await waitFor(()=>expect(container.querySelector(".cv-preview-header")).toHaveAttribute("data-suggestion-highlight","true"));
 expect(container.querySelector('[data-active-suggestion="true"]')).toHaveAttribute("data-suggestion-group","contact");
 expect(screen.getByText("Low priority")).toBeInTheDocument();
 await person.click(screen.getByRole("button",{name:"Review repetition review"}));
 await waitFor(()=>expect(container.querySelectorAll("[data-suggestion-highlight]")).toHaveLength(3));
 expect(container.querySelector('[data-active-suggestion="true"]')).toHaveAttribute("data-suggestion-group","repetition");
});
