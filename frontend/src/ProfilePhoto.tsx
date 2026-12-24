import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { NumberControl } from "./NumberControl";
import { getPhotoSettings } from "./photoSettings";
import type { PhotoSettings } from "./types/cv";
import "./profilePhoto.css";

async function preparePhoto(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a JPG, PNG or WebP photo.");
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Choose a photo smaller than 5 MB.");
  }
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error("Could not read this photo.");
    }
    const canvas = document.createElement("canvas");
    const scale = Math.min(1,768 / Math.max(image.naturalWidth,image.naturalHeight));
    canvas.width = Math.max(1,Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1,Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Photo upload is unavailable in this browser.");
    context.fillStyle = "#fff";
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(source);
  }
}

function PhotoIcon({ kind }: { kind: "add" | "edit" | "eye" | "hidden" | "delete" }) {
  const paths = {
    add: <><path d="M9 5 11 2h2l2 3h5v15H4V5Z"/><path d="M12 9v7m-3-3h6"/></>,
    edit: <><path d="m15 4 5 5M4 20l5-1L21 7a2 2 0 0 0-5-5L4 15Z"/></>,
    eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
    hidden: <><path d="m3 3 18 18M9 5a12 12 0 0 1 3 0c6 0 10 7 10 7a17 17 0 0 1-4 4M6 6a20 20 0 0 0-4 6s4 7 10 7a12 12 0 0 0 5-1"/></>,
    delete: <><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[kind]}</svg>;
}

function usePhotoUpload(onChange:(photo:string)=>void) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const generation = useRef(0);
  const latestChange = useRef(onChange);
  useEffect(()=>{latestChange.current=onChange},[onChange]);
  useEffect(()=>()=>{generation.current++},[]);
  async function upload(event:ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0];event.target.value="";
    if(!file)return;
    const id=++generation.current;setBusy(true);setError("");
    try {
      const photo=await preparePhoto(file);
      if(id===generation.current)latestChange.current(photo);
    } catch(e) {
      if(id===generation.current)setError(e instanceof Error?e.message:"Could not read this photo.");
    } finally {if(id===generation.current)setBusy(false)}
  }
  return {ref,busy,error,input:<input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Upload profile photo" hidden onChange={event=>void upload(event)}/>};
}

function PhotoDialog({value,settings,close,apply}:{
  value:string;settings:PhotoSettings;close:()=>void;
  apply:(photo:string,settings:PhotoSettings)=>void;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [photo,setPhoto]=useState(value);
  const [draft,setDraft]=useState(settings);
  const upload=usePhotoUpload(setPhoto);
  useEffect(()=>{
    const element=dialog.current!;element.showModal();
    return ()=>element.close();
  },[]);
  return createPortal(<dialog ref={dialog} className="cv-photo-dialog" aria-labelledby="photo-title" onCancel={event=>{event.preventDefault();close()}}>
    <div className="cv-photo-dialog-heading"><h2 id="photo-title">Edit profile photo</h2><button type="button" className="cv-photo-close" aria-label="Close photo settings" onClick={close}>×</button></div>
    <div className="cv-photo-stage"><img src={photo} alt="Photo settings preview" style={{objectFit:draft.fit,width:`${draft.size}pt`,height:`${draft.size/draft.aspectRatio}pt`}}/></div>
    {upload.input}
    <button className="cv-photo-replace" type="button" disabled={upload.busy} onClick={()=>upload.ref.current?.click()}>{upload.busy?"Preparing photo…":"Replace photo"}</button>
    {upload.error&&<p role="alert">{upload.error}</p>}
    <fieldset className="cv-photo-fit"><legend>Fit</legend>{(["cover","contain"] as const).map(fit=><button key={fit} type="button" aria-pressed={draft.fit===fit} onClick={()=>setDraft({...draft,fit})}>{fit==="cover"?"Cover":"Contain"}</button>)}</fieldset>
    <NumberControl label="Photo size" min={40} max={120} value={draft.size} unit="pt" onChange={size=>setDraft({...draft,size})}/>
    <NumberControl label="Aspect ratio" min={0.5} max={2} step={0.05} value={draft.aspectRatio} onChange={aspectRatio=>setDraft({...draft,aspectRatio})}/>
    <div className="cv-photo-ratios" role="group" aria-label="Aspect ratio presets">{[[1,"Square"],[1.35,"Landscape"],[0.75,"Portrait"]].map(([ratio,label])=><button key={label} type="button" aria-pressed={draft.aspectRatio===ratio} onClick={()=>setDraft({...draft,aspectRatio:Number(ratio)})}>{label}</button>)}</div>
    <div className="cv-photo-dialog-actions"><button type="button" onClick={close}>Cancel</button><button type="button" disabled={upload.busy} onClick={()=>apply(photo,draft)}>Apply photo</button></div>
  </dialog>,document.body);
}

export function ProfilePhoto({value,settings,onChange,onSettingsChange,onApply}:{
  value:string|null;settings?:PhotoSettings;onChange:(photo:string|null)=>void;
  onSettingsChange?:(settings:PhotoSettings)=>void;
  onApply?:(photo:string,settings:PhotoSettings)=>void;
}) {
  const [editing,setEditing]=useState(false);
  const config=getPhotoSettings(settings);
  const upload=usePhotoUpload(onChange);
  return <div className="cv-photo-control">
    <div className="cv-photo-row">
      {value?<img src={value} alt="Profile photo preview"/>:<button type="button" className="cv-photo-placeholder" aria-label="Add profile photo" title="Add photo" disabled={upload.busy} onClick={()=>upload.ref.current?.click()}><PhotoIcon kind="add"/></button>}
      <p>{value?(config.visible?"Photo on the page.":"Photo hidden from the page."):"No photo. Adding a photo to your CV is optional."}</p>
      <div className="cv-photo-actions">
        {value?<>
          <button type="button" aria-label="Edit photo" title="Edit photo" onClick={()=>setEditing(true)}><PhotoIcon kind="edit"/></button>
          <button type="button" aria-label={config.visible?"Hide photo":"Show photo"} title={config.visible?"Hide photo":"Show photo"} aria-pressed={config.visible} onClick={()=>onSettingsChange?.({...config,visible:!config.visible})}><PhotoIcon kind={config.visible?"eye":"hidden"}/></button>
          <button type="button" aria-label="Delete photo" title="Delete photo" onClick={()=>onChange(null)}><PhotoIcon kind="delete"/></button>
        </>:<button type="button" disabled={upload.busy} onClick={()=>upload.ref.current?.click()}>{upload.busy?"Preparing photo…":"Add photo"}</button>}
      </div>
    </div>
    {upload.input}{upload.error&&<p role="alert">{upload.error}</p>}
    {value&&editing&&<PhotoDialog value={value} settings={config} close={()=>setEditing(false)} apply={(photo,next)=>{
      if(onApply)onApply(photo,next);else {onChange(photo);onSettingsChange?.(next)}
      setEditing(false);
    }}/>}
  </div>;
}
