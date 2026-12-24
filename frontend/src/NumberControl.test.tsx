import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { NumberControl } from "./NumberControl";

test("decimal step buttons respect bounds and do not accumulate floating point errors", async () => {
  const person = userEvent.setup();
  function Control() {
    const [value, setValue] = useState(1.9);
    return (
      <NumberControl
        label="Line spacing"
        value={value}
        min={1}
        max={2}
        step={0.1}
        onChange={setValue}
      />
    );
  }
  render(<Control />);
  const input = screen.getByRole("spinbutton", { name: "Line spacing" });
  await person.click(screen.getByLabelText("Increase line spacing"));
  expect(input).toHaveValue(2);
  expect(screen.getByLabelText("Increase line spacing")).toBeDisabled();
  await person.click(screen.getByLabelText("Decrease line spacing"));
  expect(input).toHaveValue(1.9);
  fireEvent.change(input, { target: { value: "0.5" } });
  expect(input).toHaveAttribute("aria-invalid", "true");
  fireEvent.blur(input);
  expect(input).toHaveValue(1);
  expect(screen.getByLabelText("Decrease line spacing")).toBeDisabled();
});

test("clearing a field does not apply zero and blur restores the last valid value", () => {
  const change = vi.fn();
  const view = render(
    <NumberControl
      label="Text size"
      value={12}
      min={8}
      max={12}
      unit="pt"
      onChange={change}
    />,
  );
  const input = screen.getByRole("spinbutton", { name: "Text size" });
  fireEvent.change(input, { target: { value: "" } });
  expect(change).not.toHaveBeenCalled();
  fireEvent.blur(input);
  expect(input).toHaveValue(12);
  view.rerender(
    <NumberControl
      label="Text size"
      value={9}
      min={8}
      max={12}
      unit="pt"
      onChange={change}
    />,
  );
  expect(input).toHaveValue(9);
});
