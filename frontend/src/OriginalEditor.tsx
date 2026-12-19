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
import {
  converseAboutCv,
  rewriteBullet,
  type CvConversationMessage,
} from "./api/tailoring";
import "./original.css";

interface Props {
  tools?: React.ReactNode;
  exportHost: HTMLDivElement | null;
  onExport: () => void;
  pdf: Original;
  job: string;
  onReady: (pdf: Original) => void;
  onApply: (b: Block, v: TextEdit) => void;
}
function Inspector({
  pdf,
  job,
  onApply,
  block,
  close,
}: { block: Block; close: () => void } & Props) {
  const current = pdf.edits[block.id] ?? block.original;
  const [draft, setDraft] = useState(current);
  const [prompt, setPrompt] = useState("");
  const [history, setHistory] = useState<CvConversationMessage[]>([]);
  const [suggestion, setSuggestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function change(patch: Partial<TextEdit>) {
    setDraft({ ...draft, ...patch });
    setSuggestion("");
    setError("");
  }
  async function ask(action: "improve" | "shorten" | "tailor" | "custom") {
    setBusy(true);
    setError("");
    setSuggestion("");
    try {
      if (action === "custom") {
        const messages: CvConversationMessage[] = [
          ...history,
          { role: "user", content: prompt.trim() },
        ];
        const result = await converseAboutCv({
          cv: { description: draft.text },
          jobDescription: job,
          messages,
        });
        setHistory([...messages, { role: "assistant", content: result.reply }]);
        setPrompt("");
        if (result.cv.description && result.cv.description !== draft.text) {
          setSuggestion(result.cv.description);
        }
        return;
      }
      const result = await rewriteBullet({
        action,
        bullet: draft.text,
        cvContext: content(pdf),
        jobDescription: job,
      });
      setSuggestion(result.rewrittenBullet);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Emma could not rewrite this selection.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="pdf-inspector">
      <h3>Edit selection</h3>
      <label>
        Text
        <textarea
          value={draft.text}
          maxLength={3000}
          onChange={(e) => change({ text: e.target.value })}
          disabled={busy}
        />
      </label>
      <div className="pdf-tools pdf-format-fields">
        <label>
          Size (pt)
          <input
            type="number"
            step={0.25}
            min={4}
            max={150}
            value={draft.size}
            onChange={(e) => change({ size: Number(e.target.value) })}
          />
        </label>
        <label>
          Colour
          <input
            type="color"
            value={draft.color}
            onChange={(e) => change({ color: e.target.value })}
          />
        </label>
        <label>
          Alignment
          <select
            value={draft.align}
            onChange={(e) =>
              change({ align: e.target.value as TextEdit["align"] })
            }
          >
            <option value="left">Left</option>
            <option value="center">Centre</option>
            <option value="right">Right</option>
          </select>
        </label>
      </div>
      <div className="pdf-tools">
        <button
          aria-pressed={draft.bold}
          onClick={() => change({ bold: !draft.bold })}
        >
          <b>Bold</b>
        </button>
        <button
          aria-pressed={draft.italic}
          onClick={() => change({ italic: !draft.italic })}
        >
          <i>Italic</i>
        </button>
      </div>
      <h4>Ask Emma</h4>
      <div className="pdf-tools">
        {(["improve", "tailor", "shorten"] as const).map((action) => (
          <button
            key={action}
            disabled={busy || draft.text.trim().length < 3}
            onClick={() => ask(action)}
          >
            {
              {
                improve: "Improve",
                tailor: "Tailor to job",
                shorten: "Shorten to fit",
              }[action]
            }
          </button>
        ))}
      </div>
      {history.length > 0 && <p>{history.at(-1)?.content}</p>}
      <form
        className="pdf-custom"
        onSubmit={(e) => {
          e.preventDefault();
          void ask("custom");
        }}
      >
        <label>
          Ask about this selection
          <input
            value={prompt}
            maxLength={2000}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Make this CV summary shorter"
          />
        </label>
        <button disabled={busy || !prompt.trim()}>Send</button>
      </form>
      {busy && <p role="status">Preparing suggestion…</p>}
      {error && <p role="alert">{error}</p>}
      {suggestion && (
        <div className="proposal">
          <del>{draft.text}</del>
          <ins>{suggestion}</ins>
          <button onClick={() => change({ text: suggestion })}>
            Use suggestion
          </button>
          <button onClick={() => setSuggestion("")}>Discard</button>
        </div>
      )}
      <hr />
      <div className="pdf-tools">
        <button
          className="primary"
          disabled={busy || draft.size < 4 || draft.size > 150}
          onClick={() => {
            onApply(block, draft);
            close();
          }}
        >
          Apply edit
        </button>
        <button onClick={close}>Cancel</button>
        <button
          onClick={() => {
            onApply(block, block.original);
            close();
          }}
        >
          Restore original
        </button>
      </div>
      <small>
        Apply to update the preview. Edited text uses a standard PDF font and
        can shrink by up to 20% to fit. Check any links separately.
      </small>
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
  const view = data?.result;
  const toolsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!selected) return;
    toolsRef.current?.querySelector(".pdf-inspector textarea")?.scrollIntoView({
      block: "nearest",
    });
  }, [selected]);
  const block = view?.blocks.find((b) => b.id === selected);
  useEffect(() => {
    const controller = new AbortController();
    preview(pdf.file, pdf.edits, page, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setResponse({ pdf, page, result });
        if (!result.overflow.length) onReady(pdf);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setResponse({ pdf, page, error: e.message });
      });
    return () => controller.abort();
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
  return (
    <div className="original-editor">
      <aside ref={toolsRef} className="panel-v2 tools">
        {props.tools}
        <div className="pdf-tools">
          <button
            disabled={!page}
            onClick={() => go(page - 1)}
            aria-label="Previous PDF page"
          >
            ←
          </button>
          <span>
            Page {page + 1} of {view?.pages ?? "…"}
          </span>
          <button
            disabled={!view || page + 1 >= view.pages}
            onClick={() => go(page + 1)}
            aria-label="Next PDF page"
          >
            →
          </button>
          {props.exportHost &&
            createPortal(
              <>
                <button
                  className="primary"
                  disabled={
                    !view || !!view.overflow.length || !!block || saving
                  }
                  onClick={save}
                >
                  {saving ? "Exporting…" : "Export PDF"}
                </button>
                {block && (
                  <small>
                    Apply or cancel the selected edit before exporting.
                  </small>
                )}
                {!!view?.overflow.length && (
                  <small>Fix overflowing text before exporting.</small>
                )}
                {(error || data?.error) && (
                  <small>{error || data?.error}</small>
                )}
              </>,
              props.exportHost,
            )}
        </div>
        <label>
          Zoom {zoom}%{" "}
          <input
            type="range"
            min="100"
            max="240"
            step="10"
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
          />
        </label>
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
                  Page {b.page + 1} · {pdf.edits[b.id].text.slice(0, 30)}…
                </button>
              ))}
          </div>
        )}
        {block ? (
          <Inspector
            {...props}
            key={block.id}
            block={block}
            close={() => select("")}
          />
        ) : (
          <>
            <h3>Edit your original PDF</h3>
            <p>
              Select text on the page to change it or ask Emma for a rewrite.
              Apply each edit before moving on.
            </p>
            <small>
              Original artwork stays in place. Text fits within its existing
              lines. For longer sections, switch to a Joblyst template.
            </small>
          </>
        )}
        {view?.blocks
          .filter((b) => b.fitted && b.fitted < pdf.edits[b.id].size)
          .map((b) => (
            <p key={b.id}>
              Page {b.page + 1} · “{pdf.edits[b.id].text.slice(0, 24)}…” fitted
              at {b.fitted?.toFixed(1)} pt
            </p>
          ))}
      </aside>
      <div className="pdf-scroll">
        {!data && <p role="status">Rendering original PDF…</p>}
        {view && (
          <div
            className="pdf-sheet"
            style={{
              width: zoom + "%",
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
                  onClick={() => select(b.id)}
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
