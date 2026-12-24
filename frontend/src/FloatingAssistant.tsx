import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export function FloatingAssistant({children}:{children:ReactNode}) {
  const [open,setOpen]=useState(false);
  const [greeting,setGreeting]=useState(true);
  const launcher=useRef<HTMLButtonElement>(null);
  const popup=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if(open)popup.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus({preventScroll:true});
  },[open]);
  function show(){setGreeting(false);setOpen(true)}
  function minimise(){setOpen(false);launcher.current?.focus({preventScroll:true})}
  return <div className="emma-dock">
    {!open&&greeting&&<div className="emma-greeting"><button type="button" onClick={show}>Hi, I’m Emma. Need help refining your CV?</button><button type="button" aria-label="Dismiss Emma greeting" onClick={()=>setGreeting(false)}>×</button></div>}
    <div ref={popup} className="emma-popup" role="dialog" aria-labelledby="emma-popup-title" hidden={!open} onKeyDown={event=>{if(event.key==="Escape"){event.stopPropagation();minimise()}}}>
      <header><div><span className="emma-status" aria-hidden="true"/><h3 id="emma-popup-title">Emma · CV assistant</h3></div><div><button type="button" aria-label="Minimise Emma chat" onClick={minimise}>−</button><button type="button" aria-label="Close Emma chat" onClick={minimise}>×</button></div></header>
      {children}
    </div>
    <button ref={launcher} type="button" className="emma-launcher" aria-label={open?"Minimise Emma chat":"Open Emma chat"} aria-expanded={open} aria-haspopup="dialog" onClick={open?minimise:show}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 4h16v12H9l-5 4Z"/><path d="M8 8h8M8 12h5"/></svg><span>Emma</span>
    </button>
  </div>;
}
