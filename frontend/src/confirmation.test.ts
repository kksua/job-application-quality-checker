import { fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { aiFetch, resetConsent } from "./api/usage";
import { dismissConfirmation } from "./confirmation";

afterEach(() => {
  dismissConfirmation();
  resetConsent();
  vi.unstubAllGlobals();
});

test("AI consent requires explicit approval and can be cancelled", async () => {
  const send = vi.fn().mockResolvedValue(new Response());
  vi.stubGlobal("fetch", send);
  const request = () => aiFetch("/api/tailoring", { method: "POST" });
  const cancelled = expect(request()).rejects.toThrow("AI request cancelled.");
  expect(screen.getByRole("dialog")).toHaveAccessibleName(
    "Share your CV with OpenAI?",
  );
  fireEvent.click(screen.getByText("Cancel"));
  await cancelled;
  expect(send).not.toHaveBeenCalled();
  const allowed = request();
  fireEvent.click(screen.getByText("Allow AI"));
  await allowed;
  await request();
  expect(send).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("dialog")).toBeNull();
});
