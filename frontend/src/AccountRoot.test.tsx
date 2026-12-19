import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import AccountRoot from "./AccountRoot";
import { connect } from "./api/auth";

vi.mock("./api/auth", () => ({ connect: vi.fn() }));
const user = { id: "account-a", email: "sample@example.org" };
const session = { access_token: "test-only", user };
let notify: (event: string, current: typeof session | null) => void;
const auth = {
  onAuthStateChange: vi.fn((callback: typeof notify) => {
    notify = callback;
    callback("INITIAL_SESSION", null);
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  }),
  getUser: vi.fn(async () => ({ data: { user }, error: null })),
  signInWithPassword: vi.fn(async () => {
    notify("SIGNED_IN", session);
    return { error: null };
  }),
  signInWithOAuth: vi.fn(async () => ({ error: null })),
  signOut: vi.fn(async () => {
    notify("SIGNED_OUT", null);
    return { error: null };
  }),
  updateUser: vi.fn(async () => ({ error: null })),
};
beforeEach(() => {
  vi.mocked(connect).mockResolvedValue({ auth } as unknown as SupabaseClient);
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = true;
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.open = false;
    },
  });
});
afterEach(() => vi.clearAllMocks());

test("guest mode stays available when Supabase is unconfigured", async () => {
  vi.mocked(connect).mockResolvedValue(null);
  render(<AccountRoot />);
  expect(await screen.findByText("Analyse my CV")).toBeVisible();
  await userEvent.click(screen.getByText("Sign up"));
  expect(within(screen.getByRole("dialog")).getByRole("status")).toHaveTextContent("configured");
  expect(screen.queryByLabelText("Password")).toBeNull();
});

test("sign in and sign out isolate the open workspace and library", async () => {
  const person = userEvent.setup();
  render(<AccountRoot />);
  await person.click(await screen.findByText("Paste Text"));
  await person.type(screen.getByLabelText("CV text"), "Guest work");
  await person.click(screen.getByText("Sign in"));
  const dialog = within(screen.getByRole("dialog"));
  await person.type(dialog.getByLabelText("Email address"), user.email);
  await person.type(dialog.getByLabelText("Password"), "synthetic-login");
  await person.click(dialog.getByText("Sign in"));
  await screen.findByText("My account");
  expect(auth.getUser).toHaveBeenCalledWith(session.access_token);
  await person.click(screen.getByText("Paste Text"));
  expect(screen.getByLabelText("CV text")).toHaveValue("");
  await person.click(screen.getByText(/Saved CVs/));
  expect(screen.getByText(/Account library on this device/)).toBeVisible();
  await person.click(screen.getByText("My account"));
  await person.click(screen.getByText("Sign out"));
  expect(await screen.findByText("Sign up")).toBeVisible();
  expect(screen.queryByText(/Account library on this device/)).toBeNull();
});

test("recovery opens a new password form", async () => {
  render(<AccountRoot />);
  await screen.findByText("Sign up");
  act(() => notify("PASSWORD_RECOVERY", session));
  await userEvent.type(
    await screen.findByLabelText("New password"),
    "synthetic-password",
  );
  await userEvent.click(screen.getByText("Update password"));
  expect(auth.updateUser).toHaveBeenCalledWith({
    password: "synthetic-password",
  });
});
test("Google starts a redirect to this origin", async () => {
  render(<AccountRoot />);
  await userEvent.click(await screen.findByText("Sign up"));
  await userEvent.click(screen.getByText("Continue with Google"));
  expect(auth.signInWithOAuth).toHaveBeenCalledWith({
    provider: "google",
    options: { redirectTo: window.location.origin + "/" },
  });
});
