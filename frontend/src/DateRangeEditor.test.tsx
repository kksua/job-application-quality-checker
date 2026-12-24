import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { DateRangeEditor } from "./DateRangeEditor";
import { displayRange, displayDate, DateFormatContext } from "./dateFormat";
import type { DateRange } from "./types/cv";

test("month pickers preserve parsed dates and Present disables the end picker", async () => {
  const person = userEvent.setup();
  function Editor() {
    const [dates, setDates] = useState<DateRange>({
      startDate: "March 2026",
      endDate: "June 2026",
    });
    return (
      <>
        <DateRangeEditor value={dates} onChange={setDates} />
        <output>{displayRange(dates, "short")}</output>
      </>
    );
  }
  render(<Editor />);
  expect(screen.getByLabelText("Start date")).toHaveValue("2026-03");
  expect(screen.getByLabelText("End date")).toHaveValue("2026-06");
  fireEvent.change(screen.getByLabelText("Start date"), {
    target: { value: "2026-02" },
  });
  expect(screen.getByRole("status")).toHaveTextContent("Feb 2026 - Jun 2026");
  await person.click(screen.getByLabelText("Present"));
  expect(screen.getByLabelText("End date")).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent("Feb 2026 - Present");
  await person.click(screen.getByLabelText("Present"));
  expect(screen.getByLabelText("End date")).toHaveValue("");
});

test("year-only and custom dates retain their original precision", async () => {
  const person = userEvent.setup();
  function Editor() {
    const [dates, setDates] = useState<DateRange>({
      startDate: "2026",
      endDate: null,
    });
    return (
      <DateFormatContext.Provider value="iso">
        <DateRangeEditor value={dates} onChange={setDates} />
        <output>{displayRange(dates, "iso")}</output>
      </DateFormatContext.Provider>
    );
  }
  render(<Editor />);
  expect(screen.getByLabelText("Custom text")).toBeChecked();
  expect(screen.getByLabelText("Custom dates")).toHaveValue("2026");
  fireEvent.change(screen.getByLabelText("Custom dates"), {
    target: { value: "Summer 2026" },
  });
  expect(screen.getByRole("status")).toHaveTextContent("Summer 2026");
  await person.click(screen.getByLabelText("Custom text"));
  expect(screen.getByLabelText("Start date")).toHaveValue("");
  expect(screen.getByRole("status")).toHaveTextContent("Summer 2026");
  fireEvent.change(screen.getByLabelText("Start date"), {
    target: { value: "2026-09" },
  });
  expect(screen.getByRole("status")).toHaveTextContent("2026-09");
});
test("date display supports all four formats and preserves unknown text", () => {
  expect(displayDate("March 2026", "short")).toBe("Mar 2026");
  expect(displayDate("2026-03", "long")).toBe("March 2026");
  expect(displayDate("March 2026", "numeric")).toBe("03/2026");
  expect(displayDate("03/2026", "iso")).toBe("2026-03");
  expect(displayDate("2026", "numeric")).toBe("2026");
  expect(displayDate("Expected 2027", "iso")).toBe("Expected 2027");
  expect(
    displayRange(
      { startDate: "March 2026", endDate: null, customText: "March 2026" },
      "iso",
    ),
  ).toBe("March 2026");
});
