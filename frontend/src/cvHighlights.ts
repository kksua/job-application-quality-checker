import type {CvHighlightRequest} from "./workspaceEvents";

const highlightName="joblyst-cv-matches";
const normalize=(value:string)=>value.normalize("NFKC").replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g," ").trim().toLocaleLowerCase();
const escapeRegex=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");

// Text ranges paint the preview without adding markup to React's document or to exports.
function rangeAt(element:HTMLElement,start:number,end:number):Range|undefined {
  const walker=element.ownerDocument.createTreeWalker(element,NodeFilter.SHOW_TEXT);
  let node=walker.nextNode(),offset=0;
  const range=element.ownerDocument.createRange();
  let started=false;
  while(node){
    const length=node.textContent?.length??0;
    if(!started&&start<offset+length){range.setStart(node,start-offset);started=true}
    if(started&&end<=offset+length){range.setEnd(node,end-offset);return range}
    offset+=length;node=walker.nextNode();
  }
}

export function highlightCvMatches(container:HTMLElement,request:CvHighlightRequest) {
  const mode=request.mode??"text";
  const terms=[...new Set((request.texts??(request.text?[request.text]:[])).map(normalize).filter(Boolean))];
  const patterns=mode==="word"?terms.map(term=>new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegex(term)}(?![\\p{L}\\p{N}_])`,"giu")):[];
  const matches=(element:HTMLElement)=>{
    const text=element.classList.contains("pdf-target")?element.getAttribute("aria-label")??"":element.textContent??"";
    return mode==="word"?patterns.some(pattern=>{pattern.lastIndex=0;return pattern.test(text)})
      :terms.some(term=>normalize(text).includes(term));
  };
  const candidates=Array.from(container.querySelectorAll<HTMLElement>(".cv-preview-page .cv-preview-editable,.cv-preview-page li,.cv-preview-page p,.cv-preview-page h2,.cv-preview-page h4,.cv-preview-page .cv-preview-header a,.pdf-target"));
  const matching=candidates.filter(matches);
  // Keep the most specific locations, so nested formatting isn't counted twice.
  let targets=matching.filter(element=>!matching.some(child=>child!==element&&element.contains(child)));
  if(!targets.length&&mode==="text"&&request.section){
    targets=request.section==="header"?Array.from(container.querySelectorAll<HTMLElement>(".cv-preview-header"))
      :Array.from(container.querySelectorAll<HTMLElement>("[data-section]")).filter(el=>el.dataset.section===request.section);
  }
  const ranges:Range[]=[];
  let occurrences=0;
  for(const target of targets){
    target.dataset.suggestionHighlight="true";
    if(mode!=="word"){occurrences++;continue}
    const text=target.classList.contains("pdf-target")?target.getAttribute("aria-label")??"":target.textContent??"";
    let count=0;
    for(const pattern of patterns){
      pattern.lastIndex=0;
      for(const match of text.matchAll(pattern)){
        count++;
        const range=rangeAt(target,match.index,match.index+match[0].length);
        if(range)ranges.push(range);
      }
    }
    target.dataset.suggestionMatches=String(count);
    occurrences+=count;
  }
  const registry=typeof CSS!=="undefined"?(CSS as unknown as {highlights?:Map<string,unknown>}).highlights:undefined;
  const Highlight=(window as unknown as {Highlight?:new(...ranges:Range[])=>unknown}).Highlight;
  if(ranges.length&&registry&&Highlight){
    registry.set(highlightName,new Highlight(...ranges));
    for(const target of targets)if(!target.classList.contains("pdf-target"))target.dataset.highlightStyle="text";
  }
  return {targets,occurrences,clear:()=>{
    registry?.delete(highlightName);
    for(const target of targets){delete target.dataset.suggestionHighlight;delete target.dataset.suggestionMatches;delete target.dataset.highlightStyle}
  }};
}
