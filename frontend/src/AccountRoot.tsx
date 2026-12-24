import { dismissConfirmation } from "./confirmation";
import { documents } from "./api/documents";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Session, SupabaseClient, User } from "@supabase/supabase-js";
import { connect, setVerifiedUser } from "./api/auth";
import { resetConsent } from "./api/usage";
import App from "./App";
import "./account.css";

type Mode = "login" | "signup" | "forgot" | "reset" | "account";
const titles = {
  login: "Welcome back",
  signup: "Create your account",
  forgot: "Reset your password",
  reset: "Choose a new password",
  account: "Your account",
};
const actions = {
  login: "Sign in",
  signup: "Create account",
  forgot: "Send reset link",
  reset: "Update password",
  account: "Sign out",
};
const minimumPasswordLength = 8;
const base = window.location.origin + "/";
// Exchange a one-use PKCE code only once, including under React StrictMode.
async function finishCallback(client: SupabaseClient) {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("code");
  const failed = url.searchParams.has("error") || url.hash.includes("error=");
  if (!code && !failed) return false;
  history.replaceState(null, "", "/");
  if (!code || failed) throw new Error("Cancelled sign-in");
  const { data, error } = await client.auth.exchangeCodeForSession(code);
  if (error || !data.session) throw error;
  return url.searchParams.get("flow") === "reset";
}

async function startGoogle(client: SupabaseClient) {
  const popup = window.open(
    "about:blank",
    "_blank",
    "popup,width=520,height=680",
  );
  if (!popup)
    throw new Error("Allow pop-ups for Joblyst or sign in with email.");
  try {
    popup.opener = null;
    popup.sessionStorage.setItem("joblyst-google", "pending");
    const { data, error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: base, skipBrowserRedirect: true },
    });
    if (error) throw error;
    popup.location.replace(data.url);
  } catch (error) {
    popup.close();
    throw error;
  }
}

function AccountDialog({
  client,
  user,
  mode,
  show,
  close,
  problem,
  confirmLeave,
}: {
  client: SupabaseClient;
  user: User | null;
  mode: Mode;
  show: (mode: Mode) => void;
  close: () => void;
  problem: string;
  confirmLeave: () => boolean | Promise<boolean>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const newPassword = mode === "signup" || mode === "reset";
  const remaining = minimumPasswordLength - Array.from(password).length;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(problem);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const credentials = mode === "login" || mode === "signup";
  async function submit(event: FormEvent, google = false) {
    event.preventDefault();
    if (busy || (!google && newPassword && remaining > 0)) return;
    setBusy(true);
    setError("");
    setMessage("");
    const auth = client.auth;
    try {
      if (google) {
        await startGoogle(client);
        setMessage(
          "Finish Google sign-in in the new window. Your CV stays here.",
        );
      } else if (mode === "login") {
        const result = await auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (result.error) throw result.error;
        close();
      } else if (mode === "signup") {
        const { data, error } = await auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: base },
        });
        if (error) throw error;
        if (data.session) close();
        else
          setMessage(
            "Check your inbox for a confirmation link. Open it in a new tab in this browser to keep your CV open. If you already have an account, sign in instead.",
          );
      } else if (mode === "forgot") {
        const result = await auth.resetPasswordForEmail(email.trim(), {
          redirectTo: base + "?flow=reset",
        });
        if (result.error) throw result.error;
        setMessage(
          "If an account exists, check your email and open the reset link in this browser.",
        );
      } else if (mode === "reset") {
        const result = await auth.updateUser({ password });
        if (result.error) throw result.error;
        setMessage("Password updated. You can close this window.");
      } else {
        if (!(await confirmLeave())) return;
        const result = await auth.signOut({ scope: "local" });
        if (result.error) throw result.error;
        close();
      }
      setPassword("");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Unable to complete sign-in. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      className="account-dialog"
      ref={ref}
      aria-labelledby="account-title"
      onCancel={close}
    >
      <button className="account-close" aria-label="Close" onClick={close}>
        ×
      </button>
      <div className="account-brand">Joblyst</div>
      <h2 id="account-title">{titles[mode]}</h2>
      {mode === "account" && (
        <>
          <strong>{user?.email}</strong>
          <p>
            Five AI requests per day, subject to shared limits. Save up to five
            CVs in My CVs.
          </p>
          <button className="account-link" onClick={() => show("reset")}>
            Change password
          </button>
        </>
      )}
      {mode === "signup" && <p>Unlock 5 daily AI requests.</p>}
      {mode === "login" && <p>Let's get your CV job-ready.</p>}
      {mode === "account" && (
        <p className="account-hint">
          Signing out clears the editor. Your saved CVs stay in My CVs.
        </p>
      )}
      {credentials && !message && (
        <>
          <button
            className="google-login"
            disabled={busy}
            onClick={(event) => submit(event, true)}
          >
            Continue with Google
          </button>
          <div className="account-or">or use email</div>
        </>
      )}
      {!message && (
        <form onSubmit={submit}>
          {(credentials || mode === "forgot") && (
            <label>
              Email address
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
          )}
          {(credentials || mode === "reset") && (
            <>
              <label htmlFor="account-password">
                {mode === "reset" ? "New password" : "Password"}
              </label>
              <div className="password-field">
                <input
                  id="account-password"
                  type={visible ? "text" : "password"}
                  autoComplete={
                    newPassword ? "new-password" : "current-password"
                  }
                  required
                  minLength={newPassword ? minimumPasswordLength : 1}
                  aria-describedby={
                    newPassword ? "password-feedback" : undefined
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={visible ? "Hide password" : "Show password"}
                  onClick={() => setVisible((value) => !value)}
                >
                  <svg
                    aria-hidden="true"
                    width="21"
                    height="21"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  >
                    <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" />
                    <circle cx="12" cy="12" r="3" />
                    {visible && <path d="M3 3L21 21" />}
                  </svg>
                </button>
              </div>
              {newPassword && (
                <small
                  id="password-feedback"
                  aria-live="polite"
                  className={remaining <= 0 ? "password-met" : undefined}
                >
                  {!password
                    ? `At least ${minimumPasswordLength} characters`
                    : remaining > 0
                      ? `${remaining} more character${remaining === 1 ? "" : "s"} needed`
                      : "✓ Minimum length met"}
                </small>
              )}
            </>
          )}
          {mode === "login" && (
            <button
              type="button"
              className="account-link"
              onClick={() => show("forgot")}
            >
              Forgot password?
            </button>
          )}
          <button
            type="submit"
            className="account-submit"
            disabled={busy || (newPassword && remaining > 0)}
          >
            {busy ? "Please wait…" : actions[mode]}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {(credentials || mode === "forgot") && (
        <button
          className="account-link"
          onClick={() => show(mode === "login" ? "signup" : "login")}
        >
          {mode === "login" ? "Create a new account" : "Back to sign in"}
        </button>
      )}
      {message && (
        <button className="account-submit" onClick={close}>
          {user ? "Done" : "Continue as guest"}
        </button>
      )}
    </dialog>
  );
}

export default function AccountRoot() {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const callback = useRef<Promise<boolean> | null>(null);
  const leaveRef = useRef<() => boolean | Promise<boolean>>(() => true);
  const [workspace, setWorkspace] = useState(0);
  const [user, setUser] = useState<User | null>(null);
  const owner = user?.id;
  const store = useMemo(
    () => (client && owner ? documents(client, owner) : undefined),
    [client, owner],
  );
  const [mode, setMode] = useState<Mode | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let revision = 0;
    let unsubscribe: undefined | (() => void);
    let current: string | undefined;
    function identify(next: User | null) {
      if (current !== next?.id) {
        if (current) setWorkspace((key) => key + 1);
        current = next?.id;
        dismissConfirmation();
        setVerifiedUser(current);
        resetConsent();
        window.dispatchEvent(new Event("ai-usage"));
      }
      setUser(next);
    }
    function report(message: string) {
      setError(message);
      setMode("login");
    }
    connect()
      .then(async (provider) => {
        if (!active || !provider) return;
        let resetting = false;
        let failed = false;
        try {
          callback.current ??= finishCallback(provider);
          resetting = await callback.current;
        } catch {
          failed = true;
        }
        if (!active) return;
        const google = sessionStorage.getItem("joblyst-google") === "pending";
        sessionStorage.removeItem("joblyst-google");
        setClient(provider);
        if (failed)
          report(
            "This link has expired or sign-in was cancelled. Please try again.",
          );
        const { data } = provider.auth.onAuthStateChange(
          (event, session: Session | null) => {
            if (!active) return;
            if (event === "PASSWORD_RECOVERY") resetting = true;
            const id = ++revision;
            if (!session) {
              identify(null);
              resetting = false;
              if (event === "SIGNED_OUT") setMode(null);
              return;
            }
            if (
              current === session.user.id &&
              event === "SIGNED_IN" &&
              !resetting
            )
              return;
            // Keep provider requests outside the SDK's auth event lock.
            window.setTimeout(async () => {
              if (!active || id !== revision) return;
              try {
                const { data, error } = await provider.auth.getUser(
                  session.access_token,
                );
                if (!active || id !== revision) return;
                const verified = data.user;
                if (
                  error ||
                  !verified?.email_confirmed_at ||
                  verified.is_anonymous ||
                  verified.id !== session.user.id
                )
                  throw error;
                const changed = current !== verified.id;
                identify(verified);
                if (resetting) setMode("reset");
                else if (changed && !(failed && event === "INITIAL_SESSION")) {
                  setError("");
                  setMode(null);
                  if (google && !failed) window.close();
                }
                resetting = false;
              } catch {
                if (!active || id !== revision) return;
                resetting = false;
                identify(null);
                report("Could not verify this session. Please sign in again.");
              }
            }, 0);
          },
        );
        unsubscribe = () => data.subscription.unsubscribe();
      })
      .catch(() => {
        // The guest workspace remains usable if configuration is unavailable.
        if (active) setClient(null);
      });
    return () => {
      active = false;
      setVerifiedUser();
      unsubscribe?.();
    };
  }, []);
  return (
    <>
      <App
        key={workspace}
        store={store}
        leaveRef={leaveRef}
        signIn={client && !user ? () => setMode("login") : undefined}
        account={
          !client ? null : user ? (
            <button
              className="account-submit"
              onClick={() => setMode("account")}
            >
              My account
            </button>
          ) : (
            <>
              <button className="account-link" onClick={() => setMode("login")}>
                Sign in
              </button>
              <button
                className="account-submit"
                onClick={() => setMode("signup")}
              >
                Sign up
              </button>
            </>
          )
        }
      />
      {mode && client && (
        <AccountDialog
          key={mode + error}
          mode={mode}
          client={client}
          user={user}
          problem={error}
          confirmLeave={() => leaveRef.current()}
          close={() => {
            setMode(null);
            setError("");
          }}
          show={(next) => {
            setError("");
            setMode(next);
          }}
        />
      )}
    </>
  );
}
