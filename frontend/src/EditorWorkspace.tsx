import { useCallback, useEffect, useRef, useState, type ReactNode, type CSSProperties } from "react";
import "./editorWorkspace.css";
import {highlightCvMatches} from "./cvHighlights";
import type {CvHighlightRequest,SuggestionGroup} from "./workspaceEvents";

export function EditorWorkspace({bottomControls,tools,children,suggestions,assistant,saveControls,onExportHost,onToolsHost,notice,saveHint}: {
  bottomControls?:ReactNode;tools:ReactNode;children:ReactNode;suggestions:ReactNode;assistant:ReactNode;
  saveControls:ReactNode;onExportHost:(node:HTMLDivElement|null)=>void;
  onToolsHost:(node:HTMLDivElement|null)=>void;notice?:ReactNode;saveHint?:ReactNode;
}) {
  const root=useRef<HTMLElement>(null);
  const viewport=useRef<HTMLDivElement>(null);
  const editToggle=useRef<HTMLButtonElement>(null);
  const tipsToggle=useRef<HTMLButtonElement>(null);
  const [small,setSmall]=useState(()=>window.matchMedia?.("(max-width: 1000px)").matches??false);
  const [leftOpen,setLeftOpen]=useState(()=>!(window.matchMedia?.("(max-width: 1000px)").matches??false));
  const [rightOpen,setRightOpen]=useState(()=>!(window.matchMedia?.("(max-width: 1000px)").matches??false));
  const [zoom,setZoom]=useState<number|null>(null);
  const [fit,setFit]=useState(100);
  const [status,setStatus]=useState("");
  const [hasHighlight,setHasHighlight]=useState(false);
  const activeHighlight=useRef<ReturnType<typeof highlightCvMatches>|null>(null);
  const highlightRequest=useRef<CvHighlightRequest|null>(null);
  const actualZoom=zoom??fit;
  const clearHighlights=useCallback(()=>{
    highlightRequest.current=null;activeHighlight.current?.clear();activeHighlight.current=null;
    root.current?.querySelectorAll("[data-active-suggestion]").forEach(card=>card.removeAttribute("data-active-suggestion"));
    setHasHighlight(false);setStatus("CV highlights cleared.");
  },[]);

  useEffect(()=>{
    const query=window.matchMedia?.("(max-width: 1000px)");
    if(!query)return;
    const change=()=>{setSmall(query.matches);setLeftOpen(!query.matches);setRightOpen(!query.matches)};
    change();query.addEventListener("change",change);
    return ()=>query.removeEventListener("change",change);
  },[]);
  useEffect(()=>{
    const open=()=>{setLeftOpen(true);if(small)setRightOpen(false)};
    const suggestions=()=>{setRightOpen(true);if(small)setLeftOpen(false)};
    window.addEventListener("joblyst:open-editing",open);
    window.addEventListener("joblyst:open-suggestions",suggestions);
    return ()=>{window.removeEventListener("joblyst:open-editing",open);window.removeEventListener("joblyst:open-suggestions",suggestions)};
  },[small]);

  useEffect(()=>{
    let frame=0;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const review=(event:Event)=>{
      const {group}=(event as CustomEvent<{group:SuggestionGroup}>).detail;
      if(!["repetition","bullet","ats","vague","contact"].includes(group))return;
      const reduced=window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const settling=!small&&!reduced&&root.current?.dataset.rightOpen==="false";
      setRightOpen(true);if(small)setLeftOpen(false);
      root.current?.scrollIntoView?.({block:"start",behavior:reduced?"instant":"smooth"});
      cancelAnimationFrame(frame);clearTimeout(timer);
      const selectFirst=()=>{frame=requestAnimationFrame(()=>{
        const panel=root.current?.querySelector<HTMLElement>(".workspace-suggestions-scroll");
        const card=panel?.querySelector<HTMLElement>(`[data-suggestion-group="${group}"]`);
        const button=card?.querySelector<HTMLButtonElement>(".highlight-cv-button");
        if(!panel||!card||!button)return;
        panel.scrollTo?.({top:Math.max(0,panel.scrollTop+card.getBoundingClientRect().top-panel.getBoundingClientRect().top-10),behavior:"instant"});
        button.dataset.reviewNavigation="true";button.click();button.focus({preventScroll:true});
      })};
      // Let the desktop grid finish opening before measuring the note's position.
      if(settling)timer=setTimeout(selectFirst,200);else selectFirst();
    };
    window.addEventListener("joblyst:review-suggestions",review);
    return ()=>{window.removeEventListener("joblyst:review-suggestions",review);cancelAnimationFrame(frame);clearTimeout(timer)};
  },[small]);

  useEffect(()=>{
    const element=viewport.current;
    if(!element)return;
    const measure=()=>{
      root.current?.style.setProperty("--workspace-preview-height",`${element.clientHeight}px`);
      const page=element.querySelector<HTMLElement>(".cv-preview-page,.pdf-sheet");
      if(page?.offsetWidth)setFit(Math.max(25,Math.min(200,Math.floor((element.clientWidth-48)/page.offsetWidth*100))));
      const header=document.querySelector(".site-bar");
      if(header)root.current?.style.setProperty("--workspace-header-height",`${header.getBoundingClientRect().height}px`);
    };
    measure();
    const resize=typeof ResizeObserver!=="undefined"?new ResizeObserver(measure):undefined;
    resize?.observe(element);
    const header=document.querySelector(".site-bar");if(header)resize?.observe(header);
    const mutation=new MutationObserver(measure);mutation.observe(element,{childList:true,subtree:true});
    window.addEventListener("resize",measure);
    return ()=>{resize?.disconnect();mutation.disconnect();window.removeEventListener("resize",measure)};
  },[]);

  useEffect(()=>{
    let frame=0;
    function apply(scroll:boolean){
      const container=viewport.current,request=highlightRequest.current;
      if(!container||!request)return;
      activeHighlight.current?.clear();
      const result=highlightCvMatches(container,request);
      activeHighlight.current=result;
      if(!result.targets.length){setStatus("No matching CV content found. This check may refer to missing information.");return}
      if(scroll){
        if(small&&!request.keepSuggestionsOpen)container.focus({preventScroll:true});
        const targetRect=result.targets[0].getBoundingClientRect(),area=container.getBoundingClientRect();
        container.scrollTo?.({top:Math.max(0,container.scrollTop+targetRect.top-area.top-area.height/3),left:Math.max(0,container.scrollLeft+targetRect.left-area.left-24),behavior:window.matchMedia?.("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
      }
      setStatus(request.mode==="word"
        ?`Highlighted ${result.occurrences} occurrences across ${result.targets.length} CV locations.`
        :`Highlighted ${result.targets.length} CV locations.`);
    }
    function schedule(scroll:boolean){cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>apply(scroll))}
    const focus=(event:Event)=>{
      highlightRequest.current=(event as CustomEvent<CvHighlightRequest>).detail;
      setHasHighlight(true);
      if(small&&!highlightRequest.current.keepSuggestionsOpen)setRightOpen(false);
      schedule(true);
    };
    const observer=new MutationObserver(()=>{if(highlightRequest.current)schedule(false)});
    if(viewport.current)observer.observe(viewport.current,{childList:true,characterData:true,subtree:true});
    if(highlightRequest.current)schedule(false);
    const deselect=(event:PointerEvent)=>{
      if(!highlightRequest.current||!(event.target instanceof Element))return;
      if(event.target.closest('[data-suggestion-highlight], [data-active-suggestion], .highlight-cv-button, .pdf-inspector, .cv-history-actions, .workspace-zoom'))return;
      clearHighlights();
    };
    const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"&&highlightRequest.current)clearHighlights()};
    const refreshed=()=>{if(highlightRequest.current)clearHighlights()};
    window.addEventListener("joblyst:focus-preview",focus);
    window.addEventListener("joblyst:clear-highlights",refreshed);
    document.addEventListener("pointerdown",deselect);
    document.addEventListener("keydown",escape);
    return ()=>{window.removeEventListener("joblyst:focus-preview",focus);window.removeEventListener("joblyst:clear-highlights",refreshed);document.removeEventListener("pointerdown",deselect);document.removeEventListener("keydown",escape);observer.disconnect();cancelAnimationFrame(frame);activeHighlight.current?.clear()};
  },[small,clearHighlights]);

  useEffect(()=>{
    if(!small)return;
    const panel=root.current?.querySelector<HTMLElement>(leftOpen?"#workspace-editing":rightOpen?"#workspace-suggestions":"[data-none]");
    panel?.querySelector<HTMLButtonElement>("button")?.focus({preventScroll:true});
  },[small,leftOpen,rightOpen]);
  function closeDrawers(){setLeftOpen(false);setRightOpen(false);(leftOpen?editToggle:tipsToggle).current?.focus({preventScroll:true})}
  return <section id="tailor" ref={root} className="editor-workspace" aria-label="Tailor your CV workspace"
    data-left-open={leftOpen} data-right-open={rightOpen}
    onKeyDown={event=>{
      if(!small||(!leftOpen&&!rightOpen))return;
      if(event.key==="Escape"){closeDrawers();(leftOpen?editToggle:tipsToggle).current?.focus()}
      if(event.key==="Tab"){
        const panel=root.current?.querySelector(leftOpen?"#workspace-editing":"#workspace-suggestions");
        const controls=Array.from(panel?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[tabindex="0"]')??[]).filter(el=>el.getClientRects().length&&!el.closest("[hidden]"));
        const first=controls[0],last=controls.at(-1);
        if(event.shiftKey&&(document.activeElement===first||!panel?.contains(document.activeElement))){event.preventDefault();last?.focus()}
        else if(!event.shiftKey&&(document.activeElement===last||!panel?.contains(document.activeElement))){event.preventDefault();first?.focus()}
      }
    }}>
    <header className="workspace-toolbar">
      <div className="workspace-heading"><h2>Tailor your CV</h2>{saveHint&&<p>{saveHint}</p>}</div>
      <section id="finish" className="workspace-save-controls" aria-label="Export CV" tabIndex={-1}>{saveControls}<div ref={onExportHost}/></section>
    </header>
    <div className="workspace-body">
      <div className="workspace-panel-switches">
        <button ref={editToggle} type="button" aria-label={leftOpen?"Close editing panel":"Open editing panel"} aria-expanded={leftOpen} aria-controls="workspace-editing" onClick={()=>{setLeftOpen(!leftOpen);if(small)setRightOpen(false)}}><span aria-hidden="true">☷</span><span>Edit CV</span></button>
        <button ref={tipsToggle} type="button" aria-label={rightOpen?"Close suggestions":"Open suggestions"} aria-expanded={rightOpen} aria-controls="workspace-suggestions" onClick={()=>{setRightOpen(!rightOpen);if(small)setLeftOpen(false)}}><span aria-hidden="true">✎</span><span>Suggestions</span></button>
      </div>
      {small&&(leftOpen||rightOpen)&&<button className="workspace-drawer-backdrop" aria-label="Close workspace drawer" onClick={closeDrawers}/>}
      <aside className="workspace-editor tools" id="workspace-editing" aria-label="Editing panel" role={small?"dialog":undefined} aria-modal={small&&leftOpen?true:undefined} inert={!leftOpen}>
        <div className="workspace-drawer-heading"><h3>Edit your CV</h3><button type="button" aria-label="Close editing drawer" onClick={()=>{setLeftOpen(false);editToggle.current?.focus()}}>×</button></div>
        {tools}<div className="workspace-editor-extras" ref={onToolsHost}/>
      </aside>
      <div className="workspace-preview" style={{"--workspace-zoom":actualZoom/100} as CSSProperties}>
        <div ref={viewport} className="workspace-preview-scroll" role="region" aria-label="Scrollable CV document" tabIndex={0}>
          {notice}{children}
        </div>
        {bottomControls && <div className="workspace-bottom-bar">{bottomControls}</div>}
        <div className="workspace-zoom" role="toolbar" aria-label="CV preview zoom">
          <button type="button" aria-label="Zoom out" disabled={actualZoom<=25} onClick={()=>setZoom(Math.max(25,actualZoom-10))}>−</button>
          <output aria-label="Zoom percentage">{actualZoom}%</output>
          <button type="button" aria-label="Zoom in" disabled={actualZoom>=200} onClick={()=>setZoom(Math.min(200,actualZoom+10))}>+</button>
          <button type="button" aria-pressed={zoom===null} onClick={()=>setZoom(null)}>Fit to width</button>
          {hasHighlight&&<button type="button" className="workspace-clear-highlights" aria-label="Clear CV highlights" title="Clear CV highlights" onClick={clearHighlights}>×</button>}
        </div>
      </div>
      <aside className="workspace-suggestions tips" id="workspace-suggestions" aria-label="CV suggestions" role={small?"dialog":undefined} aria-modal={small&&rightOpen?true:undefined} inert={!rightOpen}>
        <div className="workspace-suggestions-heading"><h3>Suggestions</h3><button type="button" aria-label="Close suggestions panel" onClick={()=>{setRightOpen(false);tipsToggle.current?.focus()}}>×</button></div>
        <div className="workspace-suggestions-scroll">{suggestions}</div>
      </aside>
      {assistant}
      <span className="workspace-status" role="status">{status}</span>
    </div>
  </section>;
}
