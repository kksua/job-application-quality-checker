import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  limit,
  type Documents,
  type Card,
  type Snapshot,
} from "./api/documents";
import "./library.css";

export function NameDialog({
  title,
  initial,
  action,
  close,
  submit,
  error,
  busy,
  children,
}: {
  title: string;
  initial: string;
  action: string;
  close: () => void;
  submit: (value: string) => void;
  error: string;
  busy: boolean;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(initial.slice(0, 100));
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector("input")?.select();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="account-dialog cv-name"
      aria-labelledby="name-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="account-brand">Joblyst / My CVs</div>
      <h2 id="name-title">{title}</h2>
      {children}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && name.trim()) submit(name.trim());
        }}
      >
        <label>
          CV name
          <input
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Frontend developer · Paris"
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="cv-name-actions">
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button className="account-submit" disabled={busy || !name.trim()}>
            {busy ? "Saving…" : action}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function DeleteDialog({
  card,
  cancel,
  confirm,
}: {
  card: Card;
  cancel: () => void;
  confirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector("button")?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="account-dialog cv-delete"
      aria-labelledby="delete-title"
      aria-describedby="delete-warning"
      onCancel={cancel}
    >
      <div className="account-brand">Joblyst / My CVs</div>
      <h2 id="delete-title">Delete “{card.name}” and its saved files?</h2>
      <p id="delete-warning">This cannot be undone.</p>
      <div className="delete-actions">
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        <button type="button" className="delete-confirm" onClick={confirm}>
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
          </svg>
          Delete CV
        </button>
      </div>
    </dialog>
  );
}

export function Library({
  store,
  open,
  start,
  renamed,
  removed,
  canLeave,
}: {
  store: Documents;
  open: (card: Card, snapshot: Snapshot) => void;
  start: () => void;
  renamed: (before: Card, next: Card) => void;
  removed: (card: Card) => void;
  canLeave: () => boolean | Promise<boolean>;
}) {
  const [rows, setRows] = useState<Card[]>();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("updated_at");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [edit, setEdit] = useState<{ card: Card; copy: boolean }>();
  const [deleting, setDeleting] = useState<Card>();
  const [menu, setMenu] = useState("");
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    store
      .list()
      .then((data) => {
        if (active) setRows(data);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [store, retry]);
  const full = (rows?.length ?? 0) >= limit;
  const shown = rows
    ?.filter((row) =>
      row.name.toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : b[sort as "created_at" | "updated_at"].localeCompare(
            a[sort as "created_at" | "updated_at"],
          ),
    );
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMenu("");
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update My CVs.");
      setRetry((value) => value + 1);
    } finally {
      setBusy(false);
    }
  }
  function change(name: string) {
    if (!edit) return;
    const { card, copy } = edit;
    void run(async () => {
      const result = copy
        ? await store.create(name, await store.read(card), card.thumbnail)
        : await store.update(card, { name });
      if (!copy) renamed(card, result);
      setRows((old) => [
        result,
        ...(old ?? []).filter((row) => row.id !== result.id),
      ]);
      setQuery("");
      setEdit(undefined);
    });
  }
  function discard(card: Card) {
    setDeleting(undefined);
    void run(async () => {
      await store.remove(card);
      setRows((old) => old?.filter((x) => x.id !== card.id));
      removed(card);
    });
  }
  return (
    <main
      className="app-shell cv-library"
      aria-labelledby="my-cvs"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !deleting) setMenu("");
      }}
    >
      <div className="shelf-heading">
        <div>
          <h1 id="my-cvs">My CVs</h1>
          <p>
            {rows
              ? rows.length + " of " + limit + " CVs saved"
              : "Private to your account"}
          </p>
        </div>
        <button
          className="shelf-primary"
          disabled={busy}
          onClick={async () => {
            if (await canLeave()) start();
          }}
        >
          + Analyse new CV
        </button>
      </div>
      {full && (
        <p role="status">
          Your library is full. Delete a CV to make room for a new one.
        </p>
      )}
      {!!rows?.length && (
        <div className="shelf-tools">
          <input
            type="search"
            placeholder="Search CVs…"
            aria-label="Search CVs"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            aria-label="Sort CVs"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="updated_at">Last edited</option>
            <option value="created_at">Newest first</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
      )}
      {!edit && error && (
        <p role="alert">
          {error}{" "}
          <button
            onClick={() => {
              setError("");
              setRetry((n) => n + 1);
            }}
          >
            Refresh list
          </button>
        </p>
      )}
      {!rows && !error && <p role="status">Loading your CVs…</p>}
      {rows?.length === 0 && (
        <div className="shelf-empty">
          <h2>Your first CV starts here.</h2>
          <p>
            Analyse a CV and choose Save CV to return to your edits on any
            device.
          </p>
        </div>
      )}
      {!!rows?.length && !shown?.length && <p>No CVs match your search.</p>}
      <div className="shelf-grid" aria-busy={busy}>
        {shown?.map((card) => (
          <article key={card.id}>
            <button
              className="shelf-open"
              disabled={busy || card.state !== "ready"}
              aria-label={"Continue editing " + card.name}
              onClick={async () => {
                if (await canLeave())
                  void run(async () => {
                    const data = await store.read(card);
                    if (mounted.current) open(card, data);
                  });
              }}
            >
              <span className="shelf-sheet">
                {card.thumbnail ? (
                  <img src={card.thumbnail} alt="" loading="lazy" />
                ) : (
                  <span className="shelf-placeholder">CV</span>
                )}
              </span>
              <strong>{card.name}</strong>
            </button>
            {card.state === "ready" ? (
              <>
                <button
                  className="shelf-more"
                  aria-label={"Options for " + card.name}
                  aria-expanded={menu === card.id}
                  disabled={busy}
                  onClick={() => setMenu(menu === card.id ? "" : card.id)}
                >
                  •••
                </button>
                {menu === card.id && (
                  <div className="shelf-menu">
                    <button
                      onClick={() => {
                        setError("");
                        setMenu("");
                        setEdit({ card, copy: false });
                      }}
                    >
                      Rename
                    </button>
                    <button
                      disabled={full}
                      onClick={() => {
                        setError("");
                        setMenu("");
                        setEdit({ card, copy: true });
                      }}
                    >
                      Duplicate
                    </button>
                    <button onClick={() => setDeleting(card)}>Delete</button>
                  </div>
                )}
                <p>
                  <b>{card.updated_score ?? card.match_score}% match</b> ·
                  Edited{" "}
                  <time dateTime={card.updated_at}>
                    {new Date(card.updated_at).toLocaleDateString(undefined, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </time>
                </p>
              </>
            ) : (
              <p>
                {card.state === "uploading"
                  ? "Incomplete upload"
                  : "Deletion interrupted"}{" "}
                <button disabled={busy} onClick={() => setDeleting(card)}>
                  {card.state === "uploading" ? "Remove" : "Retry deletion"}
                </button>
              </p>
            )}
          </article>
        ))}
      </div>
      {deleting && (
        <DeleteDialog
          card={deleting}
          cancel={() => setDeleting(undefined)}
          confirm={() => discard(deleting)}
        />
      )}
      {edit && (
        <NameDialog
          title={edit.copy ? "Duplicate CV" : "Rename CV"}
          action={edit.copy ? "Save copy" : "Rename"}
          initial={edit.copy ? "Copy of " + edit.card.name : edit.card.name}
          busy={busy}
          submit={change}
          close={() => {
            setEdit(undefined);
            setError("");
          }}
          error={error}
        />
      )}
    </main>
  );
}
