import {
  Activity,
  Clock,
  Cpu,
  LogOut,
  RotateCcw,
  Shield,
  ShieldCheck,
  User,
  Zap,
} from "lucide-react";
import type { AuthUser, TelemetrySummary } from "../types/ops";
import { ThemeToggle } from "./ThemeToggle";

interface HeaderTelemetryProps {
  user: AuthUser;
  connected: boolean;
  providerLabel: string;
  modelLabel: string;
  lastLatencyMs: number | null;
  telemetry: TelemetrySummary | null;
  aiConfigured: boolean;
  onResetDemo: () => void;
  onLogout: () => void;
  resetting: boolean;
}

export function HeaderTelemetry({
  user,
  connected,
  providerLabel,
  modelLabel,
  lastLatencyMs,
  telemetry,
  aiConfigured,
  onResetDemo,
  onLogout,
  resetting,
}: HeaderTelemetryProps) {
  const displayLatency = lastLatencyMs ?? telemetry?.avgLatencyMs ?? null;

  return (
    <header className="surface-card rounded-2xl px-5 py-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm"
            aria-hidden="true"
          >
            <Cpu className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight">
                OpsVoice Copilot
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-xs font-semibold text-sky-700 dark:text-sky-300">
                Pune-West-FC-02 · Returns QC
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  connected
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : aiConfigured
                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    connected
                      ? "bg-emerald-500"
                      : aiConfigured
                        ? "bg-amber-500"
                        : "bg-rose-500"
                  }`}
                  aria-hidden="true"
                />
                {connected
                  ? "Live Voice Active"
                  : aiConfigured
                    ? "Standby (Ready)"
                    : "API Key Missing (.env)"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {providerLabel} · <code>{modelLabel}</code> · English + Hindi + Marathi (Code-Switched)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <dl className="flex flex-wrap items-center gap-3 text-xs">
            <div className="surface-elevated rounded-xl px-3 py-2">
              <dt className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
                <Zap className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                Voice Latency
              </dt>
              <dd className="mt-0.5 font-mono text-sm font-bold">
                {displayLatency !== null ? `${displayLatency} ms` : "—"}
              </dd>
            </div>
            <div className="surface-elevated rounded-xl px-3 py-2">
              <dt className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                Actions Executed
              </dt>
              <dd className="mt-0.5 font-mono text-sm font-bold">
                {telemetry?.actionsExecuted ?? 0}
              </dd>
            </div>
            <div className="surface-elevated rounded-xl px-3 py-2">
              <dt className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
                <Clock className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
                Time Saved
              </dt>
              <dd className="mt-0.5 font-mono text-sm font-bold">
                {telemetry ? `${telemetry.estimatedMinutesSaved} min` : "0 min"}
              </dd>
            </div>
            <div className="surface-elevated rounded-xl px-3 py-2">
              <dt className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
                <Activity className="h-3.5 w-3.5 text-violet-500" aria-hidden="true" />
                Est. Cost / Query
              </dt>
              <dd className="mt-0.5 font-mono text-sm font-bold">
                {telemetry?.estCostPerQueryInr ?? "₹0.42"}
              </dd>
            </div>
          </dl>

          <span
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
              user.role === "admin"
                ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                : "border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-300"
            }`}
          >
            {user.role === "admin" ? (
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <User className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{user.displayName}</span>
            <span className="font-mono text-[10px] uppercase opacity-80">
              {user.role}
            </span>
          </span>

          <ThemeToggle />

          <button
            type="button"
            onClick={onResetDemo}
            disabled={resetting}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {resetting ? "Resetting…" : "Reset Demo DB"}
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold transition hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>
    </header>
  );
}
