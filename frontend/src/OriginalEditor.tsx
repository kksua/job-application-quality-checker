import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import {
  content,
  download,
  preview,
  type Original,
  type Preview,
  type Block,
  type TextEdit,
} from "./original";
import { rewriteBullet } from "./api/tailoring";
import "./original.css";

interface Props {
  tools?: React.ReactNode;
  controlsHost?: HTMLDivElement|null;
  externalZoom?: boolean;
  onSelectBlock?:()=>void;
  exportHost: HTMLDivElement | null;
  onExport: () => void;
  pdf: Original;
  job: string;
  onReady: (pdf: Original) => void;
  onApply: (b: Block, v: TextEdit) => void;
}
function Inspector({ pdf, job, onApply, block }: { block: Block } & Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [suggestion, setSuggestion] = useState<{before: string; text: string}>();
  const latest = useRef(pdf.edits[block.id] ?? block.original);
  const draft = pdf.edits[block.id] ?? block.original;
  useEffect(() => { latest.current = draft; }, [draft]);
  function change(patch: Partial<TextEdit>) {
    onApply(block, { ...draft, ...patch });
  }
  async function improve() {
    const before = draft.text;
    setBusy(true); setError(""); setSuggestion(undefined);
    try {
      const result = await rewriteBullet({ action: "improve", bullet: before, cvContext: content(pdf), jobDescription: job });
      if (latest.current.text === before) setSuggestion({ before, text: result.rewrittenBullet });
    } catch (error) { setError(error instanceof Error ? error.message : "Could not improve this selection."); }
    finally { setBusy(false); }
  }
  function toggleList(numbered: boolean) {
    const lines = draft.text.split("\n");
    const active = lines.filter(line => line.trim()).every(line => numbered ? /^\d+[.)]\s/.test(line) : /^[•*-]\s/.test(line));
    let index = 0;
    change({ text: lines.map(line => {
      if (!line.trim()) return line;
      const text = line.replace(/^\s*(?:[•*-]|\d+[.)])\s+/, "");
      return active ? text : (numbered ? `${++index}. ` : "• ") + text;
    }).join("\n") });
  }
  return (
    <div className="pdf-inspector">
      <h3>Edit selection</h3>
      <div className="pdf-inspector-body">
      <div className="pdf-text-editor">
        <div className="pdf-selection-toolbar" role="toolbar" aria-label="Text formatting">
          <label>Size (pt)<input aria-label="Text size in points" type="number" step={0.25} min={4} max={150} value={draft.size} onChange={event => {
            const size = Number(event.target.value);
            if (size >= 4 && size <= 150) change({ size });
          }} /></label>
          <label>Colour<input type="color" value={draft.color} onChange={event => change({ color: event.target.value })} /></label>
          <button type="button" aria-label="Bold" title="Bold" aria-pressed={draft.bold} onClick={() => change({ bold: !draft.bold })}><b>B</b></button>
          <button type="button" aria-label="Italic" title="Italic" aria-pressed={draft.italic} onClick={() => change({ italic: !draft.italic })}><i>I</i></button>
          {(["left", "center", "right"] as const).map(align => <button key={align} type="button" aria-label={"Align " + align} title={"Align " + align} aria-pressed={draft.align === align} onClick={() => change({ align })}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d={align === "left" ? "M4 5h16M4 10h10M4 15h16M4 20h10" : align === "center" ? "M4 5h16M7 10h10M4 15h16M7 20h10" : "M4 5h16M10 10h10M4 15h16M10 20h10"} /></svg>
          </button>)}
          <button type="button" aria-label="Bulleted list" onClick={() => toggleList(false)}>• List</button>
          <button type="button" aria-label="Numbered list" onClick={() => toggleList(true)}>1. List</button>
        </div>
        <textarea aria-label="Selected text" value={draft.text} maxLength={3000} onChange={event => change({ text: event.target.value })} style={{ fontWeight: draft.bold ? 700 : 400, fontStyle: draft.italic ? "italic" : "normal", textAlign: draft.align }} />
      </div>
      {error && <p role="alert">{error}</p>}
      {suggestion && suggestion.before === draft.text && <div className="proposal">
        <p>{suggestion.text}</p>
        <button type="button" onClick={() => {change({text: suggestion.text}); setSuggestion(undefined)}}>Accept suggestion</button>
        <button type="button" onClick={() => setSuggestion(undefined)}>Dismiss</button>
      </div>}
      </div>
      <div className="pdf-selection-actions">
        <button type="button" className="pdf-restore-button" onClick={() => {setSuggestion(undefined); onApply(block, block.original)}}>Restore original</button>
        <button type="button" className="primary" disabled={busy || draft.text.trim().length < 3} onClick={improve}>{busy ? "Improving…" : "Improve with AI"}</button>
      </div>
    </div>
  );
}

export function OriginalEditor(props: Props) {
  const { pdf, onReady } = props;
  const [page, setPage] = useState(0);
  const [selected, select] = useState("");
  const [zoom, setZoom] = useState(100);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [response, setResponse] = useState<{
    pdf: Original;
    page: number;
    result?: Preview;
    error?: string;
  }>();
  const data =
    response?.pdf === pdf && response.page === page ? response : undefined;
  const view = response?.pdf.file === pdf.file && response.page === page ? response.result : undefined;
  const toolsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!selected) return;
    const inspector=toolsRef.current?.querySelector<HTMLElement>(".pdf-inspector");
    if(inspector)inspector.scrollTop=0;
    inspector?.querySelector<HTMLTextAreaElement>("textarea")?.focus({preventScroll:true});
  }, [selected]);
  useEffect(() => {
    if (!selected) return;
    function deselect(event: Event) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".pdf-inspector, .pdf-target, .cv-history-actions, .pdf-design-history, [role=dialog], .confirmation-overlay")) return;
      select("");
    }
    function escape(event: KeyboardEvent) { if (event.key === "Escape") select(""); }
    document.addEventListener("pointerdown", deselect);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", deselect); document.removeEventListener("keydown", escape); };
  }, [selected]);
  const block = pdf.blocks.find((b) => b.id === selected);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
    preview(pdf.file, pdf.edits, page, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setResponse({ pdf, page, result });
        if (!result.overflow.length) onReady(pdf);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setResponse(previous => ({ pdf, page, result: previous?.pdf.file === pdf.file && previous.page === page ? previous.result : undefined, error: e.message }));
      });
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [pdf, page, onReady]);
  async function save() {
    setError("");
    setSaving(true);
    try {
      await download(pdf);
      props.onExport();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setSaving(false);
    }
  }
  function go(n: number, id = "") {
    select(id);
    setPage(n);
    setError("");
  }
  const controls=(<aside ref={toolsRef} className="panel-v2 tools">
        {props.tools}
          {props.exportHost &&
            createPortal(
              <>
                <div className="cv-preview-actions">
                <button
                  type="button"
                  disabled={
                    !data?.result || !!data.error || !!view?.overflow.length || saving
                  }
                  onClick={save}
                >
                  {saving ? "Exporting…" : "Export PDF"}
                </button>
                </div>
                {!!view?.overflow.length && (
                  <small>Fix overflowing text before exporting.</small>
                )}
                {(error || data?.error) && (
                  <small>{error || data?.error}</small>
                )}
              </>,
              props.exportHost,
            )}
        {!props.externalZoom&&<label>
          Zoom {zoom}%{" "}
          <input
            type="range"
            min="100"
            max="240"
            step="10"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          />
        </label>}
        {(error || data?.error) && (
          <p role="alert">
            {error || data?.error} Undo the edit or switch designs.
          </p>
        )}
        {view && view.overflow.length > 0 && (
          <div role="alert">
            Some edits are too long. The original text is shown until they fit.
            {view.blocks
              .filter((b) => view.overflow.includes(b.id))
              .map((b) => (
                <button key={b.id} onClick={() => go(b.page, b.id)}>
                  Page {b.page + 1} · {(pdf.edits[b.id] ?? b.original).text.slice(0, 30)}…
                </button>
              ))}
          </div>
        )}
        {block && (
          <Inspector
            {...props}
            key={block.id}
            block={block}
          />
        )}
      </aside>);
  return (
    <div className="original-editor">
      {props.controlsHost?createPortal(controls,props.controlsHost):controls}
      <div className="pdf-scroll" aria-busy={!data}>
        {view && view.pages > 1 && (
          <nav className="pdf-tools pdf-page-navigation" aria-label="PDF pages">
            <button type="button" disabled={!page} onClick={() => go(page - 1)} aria-label="Previous PDF page">←</button>
            <span>Page {page + 1} of {view.pages}</span>
            <button type="button" disabled={page + 1 >= view.pages} onClick={() => go(page + 1)} aria-label="Next PDF page">→</button>
          </nav>
        )}
        {!view && <p role="status">Rendering original PDF…</p>}
        {view && (
          <div
            className="pdf-sheet"
            style={{
              width: props.externalZoom?view.width+"px":zoom + "%",
              aspectRatio: view.width + "/" + view.height,
            }}
          >
            <img
              src={"data:image/png;base64," + view.image}
              alt={"Original CV page " + (page + 1)}
            />
            {view.blocks
              .filter((b) => b.page === page)
              .map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className={
                    "pdf-target" +
                    (view.overflow.includes(b.id) ? " overflow" : "")
                  }
                  aria-pressed={selected === b.id}
                  aria-label={
                    "Edit " + (pdf.edits[b.id]?.text || b.original.text)
                  }
                  onClick={() => {select(b.id);props.onSelectBlock?.()}}
                  style={{
                    left: (100 * b.left) / view.width + "%",
                    top: (100 * b.top) / view.height + "%",
                    width: (100 * b.width) / view.width + "%",
                    height: (100 * b.height) / view.height + "%",
                  }}
                />
              ))}
          </div>
        )}
      </div>
    </div>
  );
}
