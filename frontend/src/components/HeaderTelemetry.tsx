import { useId } from "react";
import {
  Activity,
  Clock,
  Cpu,
  LogOut,
  Package,
  RotateCcw,
  Shield,
  ShieldCheck,
  Store,
  Truck,
  User,
  Zap,
} from "lucide-react";
import type { AuthUser, OpsMode, TelemetrySummary } from "../types/ops";
import { ThemeToggle } from "./ThemeToggle";

interface HeaderTelemetryProps {
  user: AuthUser;
  mode: OpsMode;
  onModeChange: (mode: OpsMode) => void;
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
  mode,
  onModeChange,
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
  const profilePopoverId = useId();

  return (
    <header className="surface-card rounded-xl px-3.5 py-2.5 shadow-sm">
      {/* Lean Top Row: Brand on left, Mode Switcher + Reset + Theme + Profile on right */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm"
            aria-hidden="true"
          >
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-bold tracking-tight">
                OpsVoice Copilot
              </h1>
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
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              {providerLabel} · <code>{modelLabel}</code> · English + Hindi + Marathi
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Operations mode"
            className="surface-elevated inline-flex rounded-xl p-1"
          >
            <button
              type="button"
              aria-pressed={mode === "returns_qc"}
              onClick={() => onModeChange("returns_qc")}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                mode === "returns_qc"
                  ? "bg-sky-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              <Package className="h-3.5 w-3.5" aria-hidden="true" />
              Returns QC
            </button>
            <button
              type="button"
              aria-pressed={mode === "last_mile"}
              onClick={() => onModeChange("last_mile")}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                mode === "last_mile"
                  ? "bg-sky-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
              Last-Mile Rider
            </button>
            <button
              type="button"
              aria-pressed={mode === "seller_catalog"}
              onClick={() => onModeChange("seller_catalog")}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                mode === "seller_catalog"
                  ? "bg-sky-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
              Seller Catalog
            </button>
          </div>

          <button
            type="button"
            onClick={onResetDemo}
            disabled={resetting}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {resetting ? "Resetting…" : "Reset Demo DB"}
          </button>

          <ThemeToggle />

          <button
            type="button"
            popoverTarget={profilePopoverId}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 transition hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <User className="h-4 w-4" aria-hidden="true" />
            <span className="visually-hidden">
              Account profile ({user.displayName}) and sign out
            </span>
          </button>

          <div
            id={profilePopoverId}
            popover="auto"
            className="anchored-account-popover surface-card w-60 rounded-2xl p-3.5 shadow-xl"
          >
            <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  user.role === "admin"
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                }`}
                aria-hidden="true"
              >
                {user.role === "admin" ? (
                  <Shield className="h-4 w-4" />
                ) : (
                  <User className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">{user.displayName}</p>
                <p className="truncate font-mono text-[11px] text-slate-600 dark:text-slate-400">
                  @{user.username} · {user.role.toUpperCase()}
                </p>
              </div>
            </div>
            <p className="mt-2.5 text-[11px] text-slate-600 dark:text-slate-400">
              Hub: <code>{user.hubLocation}</code>
            </p>
            <button
              type="button"
              onClick={onLogout}
              className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      </div>

      {/* Operator-only Current Session Telemetry Strip */}
      {user.role === "operator" && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
          <dl className="flex flex-wrap items-center gap-2.5 text-xs">
            <div className="surface-elevated flex items-center gap-2 rounded-lg px-2.5 py-1.5">
              <dt className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
                <Zap className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                Voice Latency
              </dt>
              <dd className="font-mono font-bold">
                {displayLatency !== null ? `${displayLatency} ms` : "—"}
              </dd>
            </div>
            <div className="surface-elevated flex items-center gap-2 rounded-lg px-2.5 py-1.5">
              <dt className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                Actions
              </dt>
              <dd className="font-mono font-bold">
                {telemetry?.actionsExecuted ?? 0}
              </dd>
            </div>
            <div className="surface-elevated flex items-center gap-2 rounded-lg px-2.5 py-1.5">
              <dt className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
                <Clock className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
                Time Saved
              </dt>
              <dd className="font-mono font-bold">
                {telemetry ? `${telemetry.estimatedMinutesSaved} min` : "0 min"}
              </dd>
            </div>
            <div className="surface-elevated flex items-center gap-2 rounded-lg px-2.5 py-1.5">
              <dt className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
                <Activity className="h-3.5 w-3.5 text-violet-500" aria-hidden="true" />
                Est. Cost / Query
              </dt>
              <dd className="font-mono font-bold">
                {telemetry?.estCostPerQueryInr ?? "—"}
              </dd>
            </div>
          </dl>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            My Current Session
          </span>
        </div>
      )}
    </header>
  );
}
