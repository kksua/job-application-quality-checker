import { askConfirmation } from "./confirmation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  encode,
  stableKey,
  type Card,
  type Documents,
  type Snapshot,
} from "./api/documents";
import { thumbnail } from "./thumbnail";

export function useSavedCv(
  store: Documents | undefined,
  snapshot: Snapshot | null,
) {
  const [active, setActive] = useState<{ card: Card; key: string }>();
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);
  const key = useMemo(
    () => (snapshot ? stableKey(encode(snapshot)) : ""),
    [snapshot],
  );
  const dirty = !!snapshot && active?.key !== key;
  const save = useCallback(
    async (name?: string) => {
      if (!store || !snapshot || lock.current || (!name && !active))
        return false;
      lock.current = true;
      setSaving(true);
      setCopyError("");
      if (!name) setError("");
      try {
        const image = await thumbnail(snapshot);
        const card = name
          ? await store.create(name, snapshot, image)
          : await store.update(active!.card, {
              ...encode(snapshot),
              thumbnail: image,
            });
        setError("");
        setActive({ card, key });
        return true;
      } catch (e) {
        (name ? setCopyError : setError)(
          e instanceof Error ? e.message : "Could not save your CV.",
        );
        return false;
      } finally {
        lock.current = false;
        setSaving(false);
      }
    },
    [active, key, snapshot, store],
  );
  useEffect(() => {
    if (!dirty || !active || saving || error || confirming) return;
    const timer = setTimeout(() => void save(), 2000);
    return () => clearTimeout(timer);
  }, [dirty, active, saving, error, save, confirming]);
  useEffect(() => {
    if (!store || (!dirty && !saving)) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [store, dirty, saving]);
  function detach() {
    setActive(undefined);
    setError("");
  }
  function allowChange(reanalyse = false) {
    if (lock.current || confirming) return false;
    if (!reanalyse && (!store || !dirty)) return true;
    setConfirming(true);
    return askConfirmation(
      reanalyse
        ? {
            section: "Analysis",
            title: "Re-run analysis?",
            detail:
              "Using the original inputs will replace your current edits.",
            action: "Re-run",
            destructive: true,
          }
        : {
            section: "CV editor",
            title: "Discard your unsaved CV edits?",
            detail: "Any changes you haven’t saved will be lost.",
            action: "Discard edits",
            destructive: true,
          },
    ).finally(() => setConfirming(false));
  }
  function attach(card: Card, data: Snapshot) {
    setError("");
    setActive({ card, key: stableKey(encode(data)) });
  }
  function renamed(previous: Card, next: Card) {
    // Do not advance a stale editor's revision if another tab changed the content.
    setActive((current) =>
      current?.card.id === previous.id &&
      current.card.revision === previous.revision
        ? { ...current, card: next }
        : current,
    );
  }
  return {
    card: active?.card,
    dirty,
    saving,
    error,
    copyError,
    clearCopyError: () => setCopyError(""),
    save,
    attach,
    detach,
    allowChange,
    renamed,
  };
}
