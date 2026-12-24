import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { rewriteBullet } from "./api/tailoring";
import { OriginalEditor } from "./OriginalEditor";
import { preview, type Original, type Preview, type TextEdit } from "./original";

vi.mock("./original", async importOriginal => ({ ...await importOriginal<typeof import("./original")>(), preview: vi.fn(), download: vi.fn() }));
vi.mock("./api/tailoring", () => ({ rewriteBullet: vi.fn() }));
const originalText: TextEdit = { text: "Built a dashboard.", size: 10, color: "#000000", bold: false, italic: false, align: "left" };
const block = { id: "text-1", page: 0, left: 10, top: 10, width: 100, height: 40, original: originalText, fitted: null };
const initial: Original = { file: new File(["pdf"], "cv.pdf"), blocks: [block], edits: {}, active: true, separate: false };
const response: Preview = { blocks: [block], pages: 1, image: "image", width: 600, height: 800, overflow: [] };

beforeEach(() => { vi.mocked(preview).mockReset(); vi.mocked(preview).mockResolvedValue(response); });

it("applies text and formatting immediately without losing selection during preview refresh", async () => {
  const applied = vi.fn();
  function Editor() {
    const [pdf, setPdf] = useState(initial);
    return <OriginalEditor pdf={pdf} job="" exportHost={null} onExport={() => {}} onReady={() => {}} onApply={(selected, edit) => {
      applied(edit);
      setPdf(current => ({ ...current, edits: { ...current.edits, [selected.id]: edit } }));
    }} />;
  }
  render(<Editor />);
  fireEvent.click(await screen.findByRole("button", { name: "Edit Built a dashboard." }));
  const textbox = screen.getByRole("textbox", { name: "Selected text" });
  expect(screen.getByRole("toolbar", { name: "Text formatting" }).compareDocumentPosition(textbox) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.change(textbox, { target: { value: "Built two dashboards." } });
  expect(applied).toHaveBeenLastCalledWith({ ...originalText, text: "Built two dashboards." });
  expect(screen.getByRole("textbox", { name: "Selected text" })).toBe(textbox);
  fireEvent.click(screen.getByRole("button", { name: "Bold" }));
  expect(applied).toHaveBeenLastCalledWith(expect.objectContaining({ bold: true, text: "Built two dashboards." }));
  await waitFor(() => expect(preview).toHaveBeenLastCalledWith(initial.file, expect.objectContaining({ "text-1": expect.objectContaining({ bold: true }) }), 0, expect.any(AbortSignal)));
  expect(screen.getByRole("textbox", { name: "Selected text" })).toHaveValue("Built two dashboards.");
  expect(screen.queryByText("Apply edit")).not.toBeInTheDocument();
  expect(screen.queryByText("Ask Emma")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Restore original" }));
  expect(textbox).toHaveValue(originalText.text);
  expect(screen.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(screen.getByRole("button", { name: "Bulleted list" }));
  expect(textbox).toHaveValue("• Built a dashboard.");
  fireEvent.click(screen.getByRole("button", { name: "Numbered list" }));
  expect(textbox).toHaveValue("1. Built a dashboard.");
});

it("improves only the selection after acceptance and deselects on outside clicks", async () => {
  vi.mocked(rewriteBullet).mockResolvedValue({ rewrittenBullet: "Built a customer dashboard." });
  const applied = vi.fn();
  render(<><button>Outside panel</button><OriginalEditor pdf={initial} job="React developer" exportHost={null} onExport={() => {}} onReady={() => {}} onApply={applied} /></>);
  const select = await screen.findByRole("button", { name: "Edit Built a dashboard." });
  fireEvent.click(select);
  expect(screen.queryByRole("button", { name: "Done editing" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Tailor my CV with AI" })).not.toBeInTheDocument();
  fireEvent.pointerDown(screen.getByRole("textbox", { name: "Selected text" }));
  expect(screen.getByRole("textbox", { name: "Selected text" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Improve with AI" }));
  await screen.findByRole("button", { name: "Accept suggestion" });
  expect(rewriteBullet).toHaveBeenCalledWith({ action: "improve", bullet: originalText.text, cvContext: originalText.text, jobDescription: "React developer" });
  expect(applied).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Accept suggestion" }));
  expect(applied).toHaveBeenCalledWith(block, { ...originalText, text: "Built a customer dashboard." });
  fireEvent.pointerDown(screen.getByRole("img", { name: "Original CV page 1" }));
  expect(screen.queryByRole("textbox", { name: "Selected text" })).not.toBeInTheDocument();
  fireEvent.click(select);
  fireEvent.pointerDown(screen.getByRole("button", { name: "Outside panel" }));
  expect(screen.queryByRole("textbox", { name: "Selected text" })).not.toBeInTheDocument();
});
