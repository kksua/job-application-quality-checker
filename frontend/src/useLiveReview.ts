import { useEffect, useMemo, useRef, useState } from "react";
import { reviewCvText, reviewIssues, type ReviewIssues } from "./api/review";
import type { AnalysisResponse } from "./types/analysis";

export function useLiveReview({analysis, draftKey, readText, enabled, reviewInitial = false}: {
  analysis: AnalysisResponse | null;
  draftKey: string;
  readText: () => string;
  enabled: boolean;
  reviewInitial?: boolean;
}) {
  const cache=useRef<{session:AnalysisResponse;source:AnalysisResponse;items:Map<string,ReviewIssues>}|undefined>(undefined);
  const [current,setCurrent]=useState<{source:AnalysisResponse;review?:ReviewIssues;error?:string}>();
  useEffect(()=>{
    if(!analysis||!enabled)return;
    const text=readText().trim();
    if(text.length<20||text.length>30000)return;
    const session=analysis.original_analysis??analysis;
    if(cache.current?.session!==session){
      cache.current={session,source:analysis,items:new Map()};
      if(!reviewInitial){cache.current.items.set(text,reviewIssues(analysis));return;}
    }
    if(cache.current.source!==analysis){
      cache.current.source=analysis;
      cache.current.items.set(text,reviewIssues(analysis));
      return;
    }
    const items=cache.current.items;
    const cached=items.get(text);
    const controller=new AbortController();
    const timer=window.setTimeout(async()=>{
      try {
        const review=cached??reviewIssues(await reviewCvText(text,controller.signal));
        if(controller.signal.aborted)return;
        items.set(text,review);
        if(items.size>20)items.delete(items.keys().next().value!);
        setCurrent(previous=>previous?.source===analysis&&previous.review===review&&!previous.error?previous:{source:analysis,review});
      } catch {
        if(!controller.signal.aborted)setCurrent(previous=>({source:analysis,review:previous?.source===analysis?previous.review:undefined,error:"Suggestions could not refresh. Try re-running the analysis."}));
      }
    },cached?0:600);
    return ()=>{window.clearTimeout(timer);controller.abort()};
  },[analysis,draftKey,readText,enabled,reviewInitial]);
  const result=useMemo(()=>analysis&&current?.source===analysis&&current.review?{...analysis,...current.review}:analysis,[analysis,current]);
  return {result,error:current?.source===analysis?current?.error:undefined};
}
