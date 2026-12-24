import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import AccountRoot from "./AccountRoot";
import { connect, setVerifiedUser } from "./api/auth";

vi.mock("./api/auth", () => ({
  connect: vi.fn(),
  setVerifiedUser: vi.fn(),
  authHeaders: vi.fn(),
}));
const user = {
  id: "account-a",
  email_confirmed_at: "2026-01-01",
  email: "sample@example.org",
};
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
  signInWithOAuth: vi.fn(async () => ({
    data: { url: "https://example.org/authorize" },
    error: null,
  })),
  signUp: vi.fn(async () => ({ data: { session: null }, error: null })),
  resetPasswordForEmail: vi.fn(async () => ({ error: null })),
  signOut: vi.fn(async () => {
    notify("SIGNED_OUT", null);
    return { error: null };
  }),
  updateUser: vi.fn(async () => ({ error: null })),
};
beforeEach(() => {
  vi.mocked(connect).mockResolvedValue({ auth } as unknown as SupabaseClient);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

test("guest mode stays available when Supabase is unconfigured", async () => {
  vi.mocked(connect).mockResolvedValue(null);
  render(<AccountRoot />);
  expect(await screen.findByText("Analyse my CV")).toBeVisible();
  expect(screen.queryByText("Sign up")).toBeNull();
  expect(screen.queryByLabelText("Password")).toBeNull();
});

test("login preserves guest edits and sign out clears the workspace", async () => {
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
  expect(screen.getByLabelText("CV text")).toHaveValue("Guest work");
  expect(screen.getByText("My CVs")).toBeVisible();
  await person.click(screen.getByText("My account"));
  await person.click(screen.getByText("Sign out"));
  expect(await screen.findByText("Sign up")).toBeVisible();
  await person.click(screen.getByText("Paste Text"));
  expect(screen.getByLabelText("CV text")).toHaveValue("");
});

test("recovery opens a new password form", async () => {
  render(<AccountRoot />);
  await screen.findByText("Sign up");
  act(() => notify("PASSWORD_RECOVERY", session));
  const input = await screen.findByLabelText("New password");
  expect(screen.getByText("Update password")).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(input).toHaveAttribute("type", "text");
  await userEvent.type(input, "synthetic-password");
  await userEvent.click(screen.getByText("Update password"));
  expect(auth.updateUser).toHaveBeenCalledWith({
    password: "synthetic-password",
  });
});
test("Google opens separately and returns to this origin", async () => {
  const replace = vi.fn();
  vi.spyOn(window, "open").mockReturnValue({
    sessionStorage: { setItem: vi.fn() },
    location: { replace },
  } as unknown as Window);
  render(<AccountRoot />);
  await userEvent.click(await screen.findByText("Sign up"));
  await userEvent.click(screen.getByText("Continue with Google"));
  expect(auth.signInWithOAuth).toHaveBeenCalledWith({
    provider: "google",
    options: {
      redirectTo: window.location.origin + "/",
      skipBrowserRedirect: true,
    },
  });
  expect(replace).toHaveBeenCalledWith("https://example.org/authorize");
});
test("blocked popup leaves email sign-in available", async () => {
  vi.spyOn(window, "open").mockReturnValue(null);
  render(<AccountRoot />);
  await userEvent.click(await screen.findByText("Sign in"));
  await userEvent.click(screen.getByText("Continue with Google"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Allow pop-ups");
  expect(screen.getByLabelText("Email address")).toBeVisible();
});
test("registration and reset links return to Joblyst", async () => {
  render(<AccountRoot />);
  await userEvent.click(await screen.findByText("Sign up"));
  await userEvent.type(screen.getByLabelText("Email address"), user.email);
  await userEvent.type(screen.getByLabelText("Password"), "synthetic-password");
  await userEvent.click(screen.getByText("Create account"));
  expect(await screen.findByText(/Check your inbox/)).toBeVisible();
  expect(auth.signUp).toHaveBeenCalledWith(
    expect.objectContaining({
      options: { emailRedirectTo: location.origin + "/" },
    }),
  );
  await userEvent.click(screen.getByText("Back to sign in"));
  await userEvent.click(screen.getByText("Forgot password?"));
  await userEvent.type(screen.getByLabelText("Email address"), user.email);
  await userEvent.click(screen.getByText("Send reset link"));
  expect(auth.resetPasswordForEmail).toHaveBeenCalledWith(user.email, {
    redirectTo: location.origin + "/?flow=reset",
  });
});
test("account changes and failed token verification reset private edits", async () => {
  render(<AccountRoot />);
  await screen.findByText("Sign up");
  act(() => notify("INITIAL_SESSION", session));
  await screen.findByText("My account");
  await userEvent.click(screen.getByText("Paste Text"));
  await userEvent.type(screen.getByLabelText("CV text"), "private");
  const second = { ...user, id: "account-b" };
  auth.getUser.mockResolvedValueOnce({ data: { user: second }, error: null });
  act(() => notify("SIGNED_IN", { ...session, user: second }));
  await waitFor(() =>
    expect(setVerifiedUser).toHaveBeenLastCalledWith(second.id),
  );
  await userEvent.click(screen.getByText("Paste Text"));
  expect(screen.getByLabelText("CV text")).toHaveValue("");
  auth.getUser.mockRejectedValueOnce(new Error("expired"));
  act(() => notify("TOKEN_REFRESHED", { ...session, user: second }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Could not verify",
  );
  expect(screen.queryByText("My account")).toBeNull();
});

test("signup gives live feedback and the visibility button never submits", async () => {
  const person = userEvent.setup();
  render(<AccountRoot />);
  await person.click(await screen.findByText("Sign up"));
  expect(screen.getByText("Unlock 5 daily AI requests.")).toBeVisible();
  await person.type(screen.getByLabelText("Email address"), user.email);
  const input = screen.getByLabelText("Password");
  const submit = screen.getByText("Create account");
  expect(input).toHaveAttribute("type", "password");
  expect(input).toHaveAccessibleDescription("At least 8 characters");
  await person.type(input, "abcde");
  expect(input).toHaveAccessibleDescription("3 more characters needed");
  await person.type(input, "fg");
  expect(input).toHaveAccessibleDescription("1 more character needed");
  expect(submit).toBeDisabled();
  await person.type(input, "h");
  expect(input).toHaveAccessibleDescription("✓ Minimum length met");
  expect(submit).toBeEnabled();
  await person.tab();
  expect(screen.getByRole("button", { name: "Show password" })).toHaveFocus();
  await person.keyboard("{Enter}");
  expect(input).toHaveAttribute("type", "text");
  expect(input).toHaveValue("abcdefgh");
  await person.click(screen.getByRole("button", { name: "Hide password" }));
  expect(input).toHaveAttribute("type", "password");
  expect(auth.signUp).not.toHaveBeenCalled();
  await person.clear(input);
  expect(submit).toBeDisabled();
  expect(input).toHaveAccessibleDescription("At least 8 characters");
});

test("login allows short existing passwords without new password feedback", async () => {
  const person = userEvent.setup();
  render(<AccountRoot />);
  await person.click(await screen.findByText("Sign in"));
  expect(screen.getByText("Let's get your CV job-ready.")).toBeVisible();
  const input = screen.getByLabelText("Password");
  await person.type(input, "abc");
  expect(input).not.toHaveAttribute("aria-describedby");
  expect(input).toHaveAttribute("autocomplete", "current-password");
  await person.click(screen.getByRole("button", { name: "Show password" }));
  expect(input).toHaveAttribute("type", "text");
  await person.click(screen.getByText("Create a new account"));
  expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
});
