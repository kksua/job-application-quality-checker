import type { Original } from "./original";
import { useCallback, useRef, useEffect, useState } from "react";
import type { Layout } from "./CvPreview";
import type { StructuredCv } from "./types/cv";
import type { AnalysisResponse } from "./types/analysis";

export interface Snapshot {
  cvText: string;
  jobDescription: string;
  analysis: AnalysisResponse;
  pdf?: Original;
  cv: StructuredCv | null;
  original: StructuredCv | null;
  layout?: Layout;
  updatedScore?: number;
}
interface Entry {
  id: string;
  name: string;
  saved: string;
  data: Snapshot;
  company: string;
  role: string;
  date: string;
  status: string;
}

function transact(database: string, action: (store: IDBObjectStore) => void) {
  return new Promise<Entry[]>((resolve, reject) => {
    const db = indexedDB.open(database, 1);
    db.onupgradeneeded = () =>
      db.result.createObjectStore("versions", { keyPath: "id" });
    db.onerror = () => reject(db.error);
    db.onblocked = () => reject(new Error("Blocked"));
    db.onsuccess = () => {
      const tx = db.result.transaction("versions", "readwrite");
      const store = tx.objectStore("versions");
      tx.onabort = () => reject(tx.error);
      try {
        action(store);
        const all = store.getAll();
        tx.oncomplete = () =>
          resolve(
            (all.result as Entry[]).sort((a, b) =>
              b.saved.localeCompare(a.saved),
            ),
          );
      } catch (error) {
        reject(error);
      }
      db.result.close();
    };
  });
}

function entry(data: Snapshot, name: string, id: string): Entry {
  return {
    id,
    name,
    data,
    saved: new Date().toISOString(),
    company: "",
    role: "",
    status: "Saved",
    date: "",
  };
}

export function Library({
  open,
  setOpen,
  owner,
  snapshot,
  onLoad,
  onSaved,
}: {
  open: boolean;
  setOpen: (v: boolean) => void;
  owner?: string;
  snapshot: Snapshot | null;
  onSaved?: () => void;
  onLoad: (v: Snapshot) => void;
}) {
  const database = owner ? "joblyst-user-" + owner : "joblyst";
  const [entries, setEntries] = useState<Entry[]>([]);
  const [auto, setAuto] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else if (dialog.current?.open) dialog.current.close();
  }, [open]);
  useEffect(() => {
    if (typeof indexedDB === "undefined") return;
    transact(database, (store) => store.count())
      .then(setEntries)
      .catch(() => setError("Local storage unavailable."));
  }, [database]);
  const change = useCallback(
    (
      action: (store: IDBObjectStore) => IDBRequest,
      afterCommit?: () => void,
    ) => {
      transact(database, action)
        .then((rows) => {
          setEntries(rows);
          afterCommit?.();
          setError("");
        })
        .catch(() =>
          setError("Could not update local data. Check browser storage."),
        );
    },
    [database],
  );
  useEffect(() => {
    if (!auto || !snapshot) return;
    const timer = setTimeout(
      () =>
        change(
          (store) => store.put(entry(snapshot, "Latest draft", "draft")),
          onSaved,
        ),
      350,
    );
    return () => clearTimeout(timer);
  }, [auto, snapshot, change, onSaved]);
  function update(
    row: Entry,
    field: keyof Pick<Entry, "role" | "company" | "date" | "status">,
    value: string,
  ) {
    transact(database, (store) => {
      const current = store.get(row.id);
      current.onsuccess = () => {
        if (current.result) store.put({ ...current.result, [field]: value });
      };
    })
      .then(() => {
        setEntries((items) =>
          items.map((item) =>
            item.id === row.id ? { ...item, [field]: value } : item,
          ),
        );
      })
      .catch(() => setError("Could not save this application."));
  }
  return (
    <dialog
      ref={dialog}
      onCancel={() => setOpen(false)}
      className="site-modal panel-v2 library"
      aria-label="Saved CVs and applications"
    >
      <button
        className="close-modal"
        onClick={() => setOpen(false)}
        aria-label="Close library"
      >
        ×
      </button>
      <h2>Saved versions &amp; applications ({entries.length})</h2>
      {open && (
        <>
          <p>
            {owner
              ? "Account library on this device. "
              : "Guest library on this device. "}
            Versions include your CV, uploaded PDF, layout, job description and
            scores. Anyone using this browser profile can access them. Clearing
            site data removes them.
          </p>
          <label>
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => setAuto(e.target.checked)}
            />{" "}
            Autosave one draft on this device for this session
          </label>
          {snapshot ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!name.trim()) return;
                const row = entry(snapshot, name.trim(), crypto.randomUUID());
                change((store) => store.put(row), onSaved);
                setName("");
              }}
            >
              <input
                aria-label="Version name"
                placeholder="Version name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={100}
              />
              <button>Save version</button>
            </form>
          ) : (
            <p>Analyse a CV to save a new version.</p>
          )}
          {entries.map((row) => (
            <article key={row.id}>
              <strong>{row.name}</strong> ·{" "}
              {row.data.updatedScore ?? row.data.analysis.match_score}%{" "}
              {row.data.updatedScore === undefined ? "original" : "edited"}{" "}
              match · {new Date(row.saved).toLocaleString()}
              <div className="job-fields">
                {row.id !== "draft" && (
                  <>
                    {(["company", "role", "date"] as const).map((field) => (
                      <label key={field}>
                        {field === "date"
                          ? "Application date"
                          : field === "role"
                            ? "Position"
                            : "Company"}
                        <input
                          type={field === "date" ? "date" : "text"}
                          defaultValue={row[field]}
                          onBlur={(e) => {
                            if (e.target.value !== row[field])
                              update(row, field, e.target.value);
                          }}
                        />
                      </label>
                    ))}
                    <label>
                      Status
                      <select
                        value={row.status}
                        onChange={(e) => update(row, "status", e.target.value)}
                      >
                        {[
                          "Saved",
                          "Applied",
                          "Interview",
                          "Offer",
                          "Rejected",
                          "Withdrawn",
                        ].map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                <button
                  onClick={() => {
                    if (
                      snapshot &&
                      !confirm(
                        "Replace the current workspace with this version?",
                      )
                    )
                      return;
                    setAuto(false);
                    onLoad(row.data);
                    setOpen(false);
                  }}
                >
                  Restore
                </button>
                <button
                  onClick={() => {
                    if (confirm("Delete this saved CV and application?")) {
                      if (row.id === "draft") setAuto(false);
                      change((store) => store.delete(row.id));
                    }
                  }}
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
          {entries.length > 0 && (
            <button
              onClick={() => {
                if (
                  confirm(
                    "Delete all saved versions, drafts and applications in this library?",
                  )
                ) {
                  setAuto(false);
                  change((store) => store.clear());
                }
              }}
            >
              Clear saved data
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
