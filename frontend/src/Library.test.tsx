import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { Library } from "./Library";
import type { Card } from "./api/documents";

function library(count: number) {
  const rows = Array.from(
    { length: count },
    (_, i) =>
      ({
        id: String(i),
        name: ["Python", "Frontend", "Full stack", "Data", "Design"][i],
        revision: 1,
        match_score: 89,
        updated_score: i ? null : 93,
        thumbnail: null,
        created_at: "2026-01-0" + (i + 1),
        updated_at: "2026-02-0" + (count - i),
        state: "ready",
        pdf_path: null,
      }) satisfies Card,
  );
  const store = {
    list: vi.fn().mockResolvedValue(rows),
    read: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };
  const removed = vi.fn();
  render(
    <Library
      store={store}
      removed={removed}
      open={vi.fn()}
      start={vi.fn()}
      renamed={vi.fn()}
      canLeave={() => true}
    />,
  );
  return { store, rows, removed };
}

test("filters and sorts only summaries and prevents another copy at five CVs", async () => {
  const person = userEvent.setup();
  const { store } = library(5);
  expect(await screen.findByText("5 of 5 CVs saved")).toBeVisible();
  expect(screen.getByText("93% match")).toBeVisible();
  await person.selectOptions(screen.getByLabelText("Sort CVs"), "name");
  expect(screen.getAllByRole("article")[0]).toHaveTextContent("Data");
  await person.type(screen.getByRole("searchbox"), "PYTHON");
  expect(screen.getAllByRole("article")).toHaveLength(1);
  await person.click(screen.getByLabelText("Options for Python"));
  expect(screen.getByText("Duplicate")).toBeDisabled();
  expect(store.read).not.toHaveBeenCalled();
});
test("renames a CV and confirms before deleting it", async () => {
  const person = userEvent.setup();
  const { store, rows, removed } = library(1);
  const next = { ...rows[0], name: "Developer", revision: 2 };
  store.update.mockResolvedValue(next);
  await person.click(await screen.findByLabelText("Options for Python"));
  await person.click(screen.getByText("Rename"));
  const input = screen.getByLabelText("CV name");
  await person.clear(input);
  await person.type(input, "Developer");
  await person.click(within(screen.getByRole("dialog")).getByText("Rename"));
  const options = await screen.findByLabelText("Options for Developer");
  await person.click(options);
  await person.click(screen.getByText("Delete"));
  const dialog = screen.getByRole("dialog", {
    name: "Delete “Developer” and its saved files?",
  });
  expect(dialog).toHaveAccessibleDescription("This cannot be undone.");
  const cancel = within(dialog).getByText("Cancel");
  expect(cancel).toHaveFocus();
  await person.click(cancel);
  expect(screen.queryByRole("dialog")).toBeNull();
  await person.click(screen.getByText("Delete"));
  fireEvent(screen.getByRole("dialog"), new Event("cancel"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(store.remove).not.toHaveBeenCalled();
  await person.click(screen.getByText("Delete"));
  await person.click(screen.getByRole("button", { name: "Delete CV" }));
  expect(store.remove).toHaveBeenCalledTimes(1);
  expect(store.remove).toHaveBeenCalledWith(next);
  expect(removed).toHaveBeenCalledWith(next);
  expect(screen.getByText("0 of 5 CVs saved")).toBeVisible();
});
