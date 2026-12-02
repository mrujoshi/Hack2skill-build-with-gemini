import { useId, useRef, useState, type FormEvent } from "react";
import { Cpu, Eye, EyeOff, KeyRound, Shield, User } from "lucide-react";
import type { AuthUser } from "../types/ops";
import { ThemeToggle } from "./ThemeToggle";

interface LoginScreenProps {
  onLoginSuccess: (user: AuthUser) => void;
}

const DEMO_ACCOUNTS = [
  {
    username: "amit",
    password: "amit123",
    label: "Amit",
    role: "Admin",
    hint: "All inventory + current & historical conversations for all operators",
  },
  {
    username: "jay",
    password: "jay123",
    label: "Jay",
    role: "Operator",
    hint: "All inventory + own conversations for current session only",
  },
  {
    username: "rohan",
    password: "rohan123",
    label: "Rohan",
    role: "Operator",
    hint: "All inventory + own conversations for current session only",
  },
];

export function LoginScreen({ onLoginSuccess }: LoginScreenProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const formId = useId();
  const usernameId = useId();
  const passwordId = useId();
  const passwordToggleWarnId = useId();
  const errorRef = useRef<HTMLDivElement | null>(null);
  const usernameRef = useRef<HTMLInputElement | null>(null);

  const submitLogin = async (u: string, p: string) => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ username: u, password: p }),
      });
      const data = (await res.json()) as { user?: AuthUser; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error || "Sign in failed. Check your username and password.");
        requestAnimationFrame(() => errorRef.current?.focus());
        return;
      }
      onLoginSuccess(data.user);
    } catch {
      setError("Unable to reach authentication server. Ensure backend is running.");
      requestAnimationFrame(() => errorRef.current?.focus());
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError("Please enter both username and password.");
      usernameRef.current?.focus();
      return;
    }
    submitLogin(username, password);
  };

  const fillDemoUser = (u: string, p: string) => {
    setUsername(u);
    setPassword(p);
    setError(null);
  };

  return (
    <div className="relative mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-5 p-6">
      <div className="fixed top-4 right-4 z-10">
        <ThemeToggle />
      </div>

      <main className="surface-card rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-600 text-white"
            aria-hidden="true"
          >
            <Cpu className="h-6 w-6" />
          </div>
          <div>
            <h1 id={`${formId}-heading`} className="text-xl font-bold">
              OpsVoice Copilot Sign In
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Pune-West-FC-02 · Role-based access for Hub Operators &amp; Admins
            </p>
          </div>
        </div>

        {error && (
          <div
            ref={errorRef}
            tabIndex={-1}
            role="alert"
            aria-live="assertive"
            className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300"
          >
            {error}
          </div>
        )}

        <form
          method="POST"
          action="/api/auth/login"
          aria-labelledby={`${formId}-heading`}
          onSubmit={handleSubmit}
          className="mt-5 space-y-4"
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor={usernameId} className="text-xs font-semibold">
              Username <span aria-hidden="true">*</span>
            </label>
            <input
              ref={usernameRef}
              id={usernameId}
              name="username"
              type="text"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (error) setError(null);
              }}
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              required
              className="min-h-12 rounded-xl border border-slate-300 bg-transparent px-3.5 text-base dark:border-slate-700"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={passwordId} className="text-xs font-semibold">
                Password <span aria-hidden="true">*</span>
              </label>
              <button
                type="button"
                aria-pressed={showPassword}
                aria-describedby={passwordToggleWarnId}
                onClick={() => setShowPassword((prev) => !prev)}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-sky-600 hover:bg-sky-500/10 dark:text-sky-400"
              >
                {showPassword ? (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {showPassword ? "Hide password" : "Show password"}
              </button>
            </div>
            <span id={passwordToggleWarnId} className="visually-hidden">
              Warning: showing your password will display it on screen.
            </span>
            <input
              id={passwordId}
              name="password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError(null);
              }}
              autoComplete="current-password"
              enterKeyHint="done"
              required
              className="min-h-12 rounded-xl border border-slate-300 bg-transparent px-3.5 text-base dark:border-slate-700"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            {submitting ? "Signing In…" : "Sign In"}
          </button>
        </form>

        {/* Demo Accounts placed underneath sign-in form */}
        <section
          aria-labelledby={`${formId}-demo-accounts`}
          className="mt-6 border-t border-slate-200 pt-4 dark:border-slate-800"
        >
          <h2
            id={`${formId}-demo-accounts`}
            className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
          >
            Demo User Accounts (Click to Fill)
          </h2>
          <div className="mt-2.5 grid gap-2">
            {DEMO_ACCOUNTS.map((acct) => (
              <button
                key={acct.username}
                type="button"
                onClick={() => fillDemoUser(acct.username, acct.password)}
                className="surface-elevated flex min-h-12 items-start justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition hover:border-sky-500"
              >
                <div className="flex items-start gap-2.5">
                  {acct.role === "Admin" ? (
                    <Shield
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-500"
                      aria-hidden="true"
                    />
                  ) : (
                    <User
                      className="mt-0.5 h-4 w-4 shrink-0 text-sky-500"
                      aria-hidden="true"
                    />
                  )}
                  <div>
                    <div className="text-xs font-bold">
                      {acct.label}{" "}
                      <span className="ml-1 rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] text-sky-700 dark:text-sky-300">
                        {acct.role}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                      {acct.hint}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {acct.username} / {acct.password}
                </span>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
