import { useState } from "react";
import { Activity, ClipboardList, Clock, ShieldCheck, Zap } from "lucide-react";
import type { TelemetrySummary } from "../types/ops";

interface AdminAuditViewProps {
  telemetry: TelemetrySummary | null;
}

export function AdminAuditView({ telemetry }: AdminAuditViewProps) {
  const [operatorFilter, setOperatorFilter] = useState<string>("ALL");

  const breakdown = telemetry?.operatorBreakdown ?? [];
  const events = (telemetry?.recentEvents ?? []).filter(
    (ev) =>
      operatorFilter === "ALL" ||
      (ev.username || "").toLowerCase() === operatorFilter.toLowerCase()
  );

  return (
    <section
      aria-labelledby="admin-audit-heading"
      className="grid h-full min-h-0 grid-cols-1 gap-2.5 lg:grid-cols-12"
    >
      {/* Left: Per-Operator Metrics Breakdown */}
      <div className="surface-card flex min-h-0 flex-col rounded-xl p-3 shadow-sm lg:col-span-6">
        <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-amber-500" aria-hidden="true" />
            <h2 id="admin-audit-heading" className="text-base font-bold">
              Per-Operator Performance &amp; Cost Breakdown
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Global rollup across all operators plus per-user turns, latency, actions, and query cost.
          </p>

          {/* Global Aggregate KPI Cards (Moved from Header for Admin) */}
          <dl className="mt-3 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
            <div className="surface-elevated rounded-xl px-3 py-2">
              <dt className="flex items-center gap-1 text-slate-600 dark:text-slate-400">
                <Zap className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                Avg Latency
              </dt>
              <dd className="mt-0.5 font-mono text-sm font-bold">
                {telemetry?.avgLatencyMs !== null && telemetry?.avgLatencyMs !== undefined
                  ? `${telemetry.avgLatencyMs} ms`
                  : "—"}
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
                {telemetry?.estCostPerQueryInr ?? "—"}
              </dd>
            </div>
          </dl>
        </div>

        <div className="scroller mt-3 min-h-0 flex-1 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <caption className="visually-hidden">
              Per-Operator Performance and Cost Breakdown
            </caption>
            <thead>
              <tr className="border-b border-slate-300/70 text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <th scope="col" className="py-2 pr-3">Operator</th>
                <th scope="col" className="py-2 pr-3">Turns</th>
                <th scope="col" className="py-2 pr-3">Avg Latency</th>
                <th scope="col" className="py-2 pr-3">Actions</th>
                <th scope="col" className="py-2 pr-3">Notes</th>
                <th scope="col" className="py-2 pr-3">Time Saved</th>
                <th scope="col" className="py-2">Cost / Query</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {breakdown.map((op) => (
                <tr key={op.id}>
                  <td className="py-2.5 pr-3">
                    <div className="font-bold">{op.display_name}</div>
                    <div className="font-mono text-[10px] uppercase text-slate-500">
                      @{op.username} · {op.role}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 font-mono font-semibold">
                    {op.voice_turns}
                  </td>
                  <td className="py-2.5 pr-3 font-mono">
                    {op.avg_latency_ms !== null ? `${op.avg_latency_ms} ms` : "—"}
                  </td>
                  <td className="py-2.5 pr-3 font-mono font-semibold">
                    {op.actions_executed}
                  </td>
                  <td className="py-2.5 pr-3 font-mono">{op.notes_captured}</td>
                  <td className="py-2.5 pr-3 font-mono">
                    {op.estimated_minutes_saved} min
                  </td>
                  <td className="py-2.5 font-mono">
                    {op.est_cost_per_query_inr}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Right: Filterable Chronological Audit Event Log */}
      <div className="surface-card flex min-h-0 flex-col rounded-xl p-3 shadow-sm lg:col-span-6">
        <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold">Chronological Audit Trail</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Real-time tool executions, voice turns, and knowledge captures.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {["ALL", "jay", "rohan", "amit"].map((op) => (
                <button
                  key={op}
                  type="button"
                  onClick={() => setOperatorFilter(op)}
                  className={`min-h-8 rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize ${
                    operatorFilter === op
                      ? "bg-sky-600 text-white"
                      : "border border-slate-300 dark:border-slate-700"
                  }`}
                >
                  {op === "ALL" ? "All" : op}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="scroller mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {events.length === 0 ? (
            <div className="surface-elevated rounded-xl p-4 text-center text-xs text-slate-500">
              No audit events recorded for this filter yet.
            </div>
          ) : (
            events.map((ev) => (
              <article
                key={ev.id}
                className="surface-elevated rounded-xl px-3.5 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold">
                      {ev.display_name || "Unattributed"}
                    </span>
                    <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                      {ev.event_type}
                    </span>
                    {ev.latency_ms !== null && (
                      <span className="font-mono text-[10px] text-slate-500">
                        {ev.latency_ms} ms
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">
                    {new Date(ev.created_at).toLocaleString()}
                  </span>
                </div>
                <p className="mt-1 text-slate-700 dark:text-slate-300">
                  {ev.summary}
                </p>
              </article>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
