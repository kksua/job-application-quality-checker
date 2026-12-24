import {afterEach,test,expect,vi} from "vitest";
import {highlightCvMatches} from "./cvHighlights";

afterEach(()=>vi.unstubAllGlobals());

test("word highlights cover every whole-word occurrence across formatting and pages",()=>{
  const registry=new Map<string,{ranges:Range[]}>();
  vi.stubGlobal("CSS",{highlights:registry});
  vi.stubGlobal("Highlight",class {ranges:Range[];constructor(...ranges:Range[]){this.ranges=ranges}});
  const container=document.createElement("div");
  container.innerHTML='<article class="cv-preview-page"><p><span class="cv-preview-editable">Re<strong>act</strong> and React.</span></p><ul><li>React Testing Library</li></ul><p>Reactive systems</p></article><article class="cv-preview-page"><span class="cv-preview-editable">REACT skills</span></article>';
  const before=container.innerHTML;
  const result=highlightCvMatches(container,{text:"react",mode:"word"});
  expect(result.targets).toHaveLength(3);
  expect(result.occurrences).toBe(4);
  expect(registry.get("joblyst-cv-matches")?.ranges.map(range=>range.toString())).toEqual(["React","React","React","REACT"]);
  expect(container.querySelector("p[data-suggestion-highlight]")).toBeNull();
  expect(container.querySelectorAll('[data-highlight-style="text"]')).toHaveLength(3);
  result.clear();
  expect(registry.size).toBe(0);
  expect(container.innerHTML).toBe(before);
});

test("all matching bullets are selected without highlighting ancestor sections or unrelated bullets",()=>{
  const container=document.createElement("div");
  container.innerHTML='<article class="cv-preview-page"><div data-section="experience"><ul><li><span class="cv-preview-editable">Built React interfaces.</span></li><li><span class="cv-preview-editable">Designed API services.</span></li><li><span class="cv-preview-editable">Reduced costs by 20%.</span></li></ul></div></article><article class="cv-preview-page"><ul><li><span class="cv-preview-editable">Built React interfaces.</span></li></ul></article>';
  const result=highlightCvMatches(container,{texts:["Built React interfaces.","Designed API services."],mode:"bullets"});
  expect(result.targets).toHaveLength(3);
  expect(result.targets.map(target=>target.textContent)).toEqual(["Built React interfaces.","Designed API services.","Built React interfaces."]);
  expect(container.querySelector('[data-section="experience"]')).not.toHaveAttribute("data-suggestion-highlight");
  result.clear();
  const missing=highlightCvMatches(container,{texts:["An old bullet that was edited."],section:"experience",mode:"bullets"});
  expect(missing.targets).toHaveLength(0);
});
