import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Session, SupabaseClient, User } from "@supabase/supabase-js";
import { connect } from "./api/auth";
import { resetConsent } from "./api/usage";
import App from "./App";
import { Library } from "./Library";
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
const base = window.location.origin + "/";
const initialUrl = new URL(window.location.href);
const recovery =
  initialUrl.searchParams.get("flow") === "reset" &&
  initialUrl.searchParams.has("code");
const failed =
  initialUrl.searchParams.has("error") || initialUrl.hash.includes("error=");
function AccountDialog({
  client,
  user,
  mode,
  show,
  close,
  problem,
}: {
  client: SupabaseClient | null;
  user: User | null;
  mode: Mode;
  show: (mode: Mode) => void;
  close: () => void;
  problem: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
    if (!client || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    const auth = client.auth;
    try {
      if (google) {
        const result = await auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo: base },
        });
        if (result.error) throw result.error;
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
            "Check your inbox for a confirmation link. Open it in this browser. If you already have an account, sign in instead.",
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
            Five AI requests per day, subject to shared limits. Your library
            stays in this browser.
          </p>
          <button className="account-link" onClick={() => show("reset")}>
            Change password
          </button>
        </>
      )}
      {credentials && (
        <p>Get five daily AI requests and a separate library on this device.</p>
      )}
      {mode !== "forgot" && mode !== "reset" && (
        <p className="account-hint">
          Save your work first. Switching accounts clears the open editor. Saved
          versions stay in their own library.
        </p>
      )}
      {!client && !problem && (
        <p role="status">
          Sign-in hasn't been configured yet. You can continue as a guest.
        </p>
      )}
      {client && credentials && (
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
      {client && !message && (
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
            <label>
              {mode === "reset" ? "New password" : "Password"}
              <input
                type="password"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                required
                minLength={mode === "login" ? 1 : 8}
                placeholder={mode === "login" ? "" : "At least 8 characters"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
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
          <button type="submit" className="account-submit" disabled={busy}>
            {busy ? "Please wait…" : actions[mode]}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {client && (credentials || mode === "forgot") && (
        <button
          className="account-link"
          onClick={() => show(mode === "login" ? "signup" : "login")}
        >
          {mode === "login" ? "Create a new account" : "Back to sign in"}
        </button>
      )}
      {(!client || message) && (
        <button className="account-submit" onClick={close}>
          {user ? "Done" : "Continue as guest"}
        </button>
      )}
    </dialog>
  );
}

export default function AccountRoot() {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let revision = 0;
    let unsubscribe: undefined | (() => void);
    let current: string | undefined;
    let resetting = recovery;
    function report(message: string) {
      setError(message);
      setMode("login");
      setLoading(false);
    }
    connect()
      .then((provider) => {
        if (!active) return;
        if (!provider) {
          setLoading(false);
          return;
        }
        setClient(provider);
        const { data } = provider.auth.onAuthStateChange(
          (event, session: Session | null) => {
            if (!active) return;
            if (event === "PASSWORD_RECOVERY") resetting = true;
            const id = ++revision;
            if (!session) {
              resetConsent();
              setUser(null);
              current = undefined;
              setLoading(false);
              if (event === "SIGNED_OUT") setMode(null);
              if (
                event === "INITIAL_SESSION" &&
                (failed || initialUrl.searchParams.has("code"))
              ) {
                history.replaceState(null, "", "/");
                report(
                  "This link has expired or sign-in was cancelled. Please try again.",
                );
              }
              return;
            }
            if (current === session.user.id && !resetting) return;
            // Keep provider requests outside the SDK's auth event lock.
            window.setTimeout(async () => {
              if (!active || id !== revision) return;
              try {
                const { data, error } = await provider.auth.getUser(
                  session.access_token,
                );
                if (!active || id !== revision) return;
                if (error || !data.user) throw error;
                current = data.user.id;
                resetConsent();
                setUser(data.user);
                setError("");
                setLoading(false);
                setMode(resetting ? "reset" : null);
                resetting = false;
                if (initialUrl.searchParams.has("code") || failed)
                  history.replaceState(null, "", "/");
              } catch {
                if (!active || id !== revision) return;
                setUser(null);
                current = undefined;
                report("Could not verify this session. Please sign in again.");
              }
            }, 0);
          },
        );
        unsubscribe = () => data.subscription.unsubscribe();
      })
      .catch(() => {
        if (active) {
          setLoading(false);
          setError(
            "Sign-in service unavailable. Continue as a guest or refresh to retry.",
          );
        }
      });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);
  const owner = user?.id;
  if (loading)
    return (
      <div className="account-loading" role="status">
        Opening Joblyst…
      </div>
    );
  return (
    <>
      <App
        key={owner ?? "guest"}
        owner={owner}
        library={Library}
        account={
          user ? (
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
      {mode && (
        <AccountDialog
          key={mode}
          mode={mode}
          client={client}
          user={user}
          problem={error}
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
