import { BookOpen, CheckCircle2, FileWarning, Wrench } from "lucide-react";
import type { CitationItem, ToolActivity } from "../types/ops";

interface GroundingPanelProps {
  citations: CitationItem[];
  toolActivities: ToolActivity[];
}

export function GroundingPanel({
  citations,
  toolActivities,
}: GroundingPanelProps) {
  return (
    <section
      aria-labelledby="grounding-heading"
      className="surface-card flex h-full flex-col gap-2.5 rounded-xl p-3 shadow-sm"
    >
      <div className="border-b border-slate-200 pb-2 dark:border-slate-800">
        <h2 id="grounding-heading" className="text-base font-bold">
          Enterprise Grounding &amp; Action Path
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Cross-language retrieval from English SOPs, Slack threads, and Jira history + live tool execution.
        </p>
      </div>

      {/* Cited Sources */}
      <div className="flex min-h-0 flex-1 flex-col">
        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          Retrieved Knowledge Citations ({citations.length})
        </h3>
        <div className="scroller min-h-[160px] flex-1 space-y-2 overflow-y-auto pr-1">
          {citations.length === 0 ? (
            <div className="surface-elevated rounded-xl p-4 text-center text-xs text-slate-500 dark:text-slate-400">
              Citations appear here automatically when OpsVoice searches English SOPs, Slack alerts, or Jira history.
            </div>
          ) : (
            citations.map((c) => (
              <article
                key={`${c.docId}-${c.sourceRef}`}
                className="surface-elevated rounded-xl p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-md bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-700 dark:text-sky-300">
                    {c.sourceType}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {c.sourceRef} · score {c.score}
                  </span>
                </div>
                <h4 className="mt-1.5 font-bold">{c.title}</h4>
                <p className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">
                  {c.content}
                </p>
              </article>
            ))
          )}
        </div>
      </div>

      {/* Tool Calls & Decision Execution Log */}
      <div className="flex min-h-0 flex-1 flex-col border-t border-slate-200 pt-3 dark:border-slate-800">
        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
          Backend Execution Trace ({toolActivities.length})
        </h3>
        <div className="scroller min-h-[150px] flex-1 space-y-2 overflow-y-auto pr-1">
          {toolActivities.length === 0 ? (
            <div className="surface-elevated rounded-xl p-4 text-center text-xs text-slate-500 dark:text-slate-400">
              Live WMS lookups, Jira ticket creations, and Slack alerts executed by Gemini Live will trace here.
            </div>
          ) : (
            toolActivities.map((t) => (
              <div
                key={t.id}
                className="surface-elevated flex items-start justify-between gap-2 rounded-xl px-3 py-2 text-xs"
              >
                <div className="flex items-start gap-2">
                  {t.status === "error" ? (
                    <FileWarning
                      className="mt-0.5 h-4 w-4 shrink-0 text-rose-500"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        t.status === "running"
                          ? "animate-pulse text-amber-500"
                          : "text-emerald-500"
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <div>
                    <p className="font-mono text-[11px] font-bold">
                      {t.name}{" "}
                      <span className="font-sans font-normal opacity-75">
                        ({t.status})
                      </span>
                    </p>
                    {t.summary && (
                      <p className="mt-0.5 text-slate-700 dark:text-slate-300">
                        {t.summary}
                      </p>
                    )}
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[10px] text-slate-500">
                  {t.timestamp}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
