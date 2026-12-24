import { act, renderHook } from "@testing-library/react";
import { expect, vi, test, afterEach } from "vitest";
import { useSavedCv } from "./useSavedCv";
import { encode, type Snapshot, type Card } from "./api/documents";
vi.mock("./thumbnail", () => ({ thumbnail: async () => null }));
afterEach(() => vi.useRealTimers());
const snapshot = {
  cvText: "source",
  jobDescription: "test role",
  analysis: { match_score: 76 },
  cv: { summary: "draft" },
  original: null,
} as Snapshot;
const card = { id: "a", revision: 1, name: "Developer" } as Card;
const store = () => ({
  create: vi.fn().mockResolvedValue(card),
  list: vi.fn(),
  read: vi.fn(),
  remove: vi.fn(),
  update: vi.fn(),
});
test("manual first save, debounced edits, failure and retry", async () => {
  vi.useFakeTimers();
  const db = store();
  const { result, rerender } = renderHook(
    (data: Snapshot) => useSavedCv(db, data),
    { initialProps: snapshot },
  );
  await act(() => vi.advanceTimersByTimeAsync(2100));
  expect(db.create).not.toHaveBeenCalled();
  await act(async () => {
    await result.current.save("Developer");
  });
  expect(result.current.dirty).toBe(false);
  db.update.mockRejectedValueOnce(new Error("offline"));
  rerender({ ...snapshot, updatedScore: 80 });
  await act(() => vi.advanceTimersByTimeAsync(1500));
  rerender({ ...snapshot, updatedScore: 86 });
  await act(() => vi.advanceTimersByTimeAsync(1999));
  expect(db.update).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(db.update).toHaveBeenCalledWith(
    card,
    expect.objectContaining({ updated_score: 86 }),
  );
  expect(result.current.error).toBe("offline");
  expect(result.current.dirty).toBe(true);
  db.update.mockResolvedValueOnce({ ...card, revision: 2 });
  await act(async () => {
    await result.current.save();
  });
  expect(result.current.dirty).toBe(false);
  expect(result.current.error).toBe("");
});
test("an edit during a save is queued against the next revision", async () => {
  vi.useFakeTimers();
  const db = store();
  const { result, rerender } = renderHook(
    (data: Snapshot) => useSavedCv(db, data),
    { initialProps: snapshot },
  );
  act(() => result.current.attach(card, snapshot));
  let resolve!: (value: Card) => void;
  const first = new Promise<Card>((done) => {
    resolve = done;
  });
  db.update
    .mockReturnValueOnce(first)
    .mockResolvedValueOnce({ ...card, revision: 3 });
  rerender({ ...snapshot, updatedScore: 82 });
  await act(() => vi.advanceTimersByTimeAsync(2000));
  rerender({ ...snapshot, updatedScore: 91 });
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(db.update).toHaveBeenCalledTimes(1);
  await act(async () => {
    resolve({ ...card, revision: 2 });
    await first;
  });
  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(db.update).toHaveBeenLastCalledWith(
    expect.objectContaining({ revision: 2 }),
    expect.objectContaining({ updated_score: 91 }),
  );
  expect(result.current.dirty).toBe(false);
});
test("PDF metadata includes edits and layout state without binary bytes", () => {
  const file = new File(["data"], "draft.pdf");
  const data = encode({
    ...snapshot,
    pdf: { file, blocks: [], edits: {}, separate: true, active: false },
  });
  expect(data.pdf_state).toEqual({
    filename: "draft.pdf",
    blocks: [],
    edits: {},
    separate: true,
    active: false,
  });
});

test("loading JSONB with reordered fields keeps the saved revision clean", async () => {
  vi.useFakeTimers();
  const db = store();
  const data = {
    ...snapshot,
    analysis: { ...snapshot.analysis, ats_readiness_score: 84 },
    updatedScore: 90,
  };
  const { result } = renderHook(() => useSavedCv(db, data));
  act(() =>
    result.current.attach(card, {
      ...data,
      analysis: Object.assign({ ats_readiness_score: 84 }, snapshot.analysis),
    }),
  );
  await act(() => vi.advanceTimersByTimeAsync(2500));
  expect(result.current.dirty).toBe(false);
  expect(db.update).not.toHaveBeenCalled();
});
test("a rejected copy does not interrupt autosave for the original", async () => {
  vi.useFakeTimers();
  const db = store();
  db.create.mockRejectedValueOnce(new Error("quota"));
  const { result, rerender } = renderHook((s: Snapshot) => useSavedCv(db, s), {
    initialProps: snapshot,
  });
  act(() => result.current.attach(card, snapshot));
  await act(async () => {
    await result.current.save("Copy");
  });
  expect(result.current.copyError).toBe("quota");
  expect(result.current.error).toBe("");
  db.update.mockResolvedValueOnce({ ...card, revision: 2 });
  rerender({ ...snapshot, updatedScore: 79 });
  await act(() => vi.advanceTimersByTimeAsync(2100));
  expect(result.current.card?.revision).toBe(2);
});
