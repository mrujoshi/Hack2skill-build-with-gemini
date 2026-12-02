import { useId, useRef, useState } from "react";
import {
  Database,
  Hash,
  Layers,
  MessageSquare,
  Package,
  Ticket,
} from "lucide-react";
import type {
  AuthUser,
  ConversationDetailMessage,
  ConversationSummary,
  DashboardPayload,
  KnowledgeChunk,
} from "../types/ops";

interface EnterpriseSystemsPanelProps {
  user: AuthUser;
  dashboard: DashboardPayload | null;
  conversations: ConversationSummary[];
}

type TabId = "wms" | "jira" | "slack" | "knowledge" | "conversations";

export function EnterpriseSystemsPanel({
  user,
  dashboard,
  conversations,
}: EnterpriseSystemsPanelProps) {
  const [activeTab, setActiveTab] = useState<TabId>("wms");
  const [operatorFilter, setOperatorFilter] = useState<string>("ALL");
  const [scopeFilter, setScopeFilter] = useState<"ALL" | "CURRENT" | "HISTORICAL">("ALL");
  const [selectedDoc, setSelectedDoc] = useState<KnowledgeChunk | null>(null);
  const [selectedConv, setSelectedConv] = useState<{
    summary: ConversationSummary;
    messages: ConversationDetailMessage[];
    loading: boolean;
    error: string | null;
  } | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const baseId = useId();

  const tabs: Array<{ id: TabId; label: string; count: number; icon: typeof Package }> = [
    {
      id: "wms",
      label: "WMS Orders",
      count: dashboard?.wms.orders.length ?? 0,
      icon: Package,
    },
    {
      id: "jira",
      label: "Jira Queue",
      count: dashboard?.tickets.length ?? 0,
      icon: Ticket,
    },
    {
      id: "slack",
      label: "Slack Ops",
      count: dashboard?.slack.length ?? 0,
      icon: Hash,
    },
    {
      id: "knowledge",
      label: "Knowledge",
      count: dashboard?.knowledge.length ?? 0,
      icon: Database,
    },
    {
      id: "conversations",
      label: user.role === "admin" ? "All Chats" : "My Session",
      count: conversations.length,
      icon: MessageSquare,
    },
  ];

  const openDocModal = (doc: KnowledgeChunk) => {
    setSelectedConv(null);
    setSelectedDoc(doc);
    dialogRef.current?.showModal();
  };

  const openConversationModal = async (conv: ConversationSummary) => {
    setSelectedDoc(null);
    setSelectedConv({
      summary: conv,
      messages: [],
      loading: true,
      error: null,
    });
    dialogRef.current?.showModal();
    try {
      const res = await fetch(
        `/api/conversations/${encodeURIComponent(conv.id)}/messages`,
        { credentials: "include" }
      );
      const data = (await res.json()) as {
        messages?: ConversationDetailMessage[];
        error?: string;
      };
      if (!res.ok) {
        setSelectedConv((prev) =>
          prev ? { ...prev, loading: false, error: data.error || "Failed to load" } : null
        );
        return;
      }
      setSelectedConv((prev) =>
        prev
          ? { ...prev, loading: false, messages: data.messages || [] }
          : null
      );
    } catch {
      setSelectedConv((prev) =>
        prev ? { ...prev, loading: false, error: "Network error loading transcript" } : null
      );
    }
  };

  const filteredConversations = conversations.filter((c) => {
    if (user.role === "admin" && operatorFilter !== "ALL") {
      if (c.username.toLowerCase() !== operatorFilter.toLowerCase()) return false;
    }
    if (scopeFilter === "CURRENT" && !c.is_current_session) return false;
    if (scopeFilter === "HISTORICAL" && c.is_current_session) return false;
    return true;
  });

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setActiveTab(tabs[(idx + 1) % tabs.length].id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveTab(tabs[(idx - 1 + tabs.length) % tabs.length].id);
    }
  };

  return (
    <aside
      aria-labelledby="systems-heading"
      className="surface-card flex h-full flex-col rounded-2xl p-4 shadow-sm"
    >
      <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <h2 id="systems-heading" className="text-base font-bold">
            Connected Enterprise Systems
          </h2>
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <Layers className="h-3 w-3" aria-hidden="true" />
            PostgreSQL + pgvector
          </span>
        </div>
        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
          Live proxy interface tables updated directly by Gemini Live voice tool calls.
        </p>

        {/* Accessible ARIA Tablist */}
        <div
          role="tablist"
          aria-label="Enterprise system views"
          className="mt-3 flex flex-wrap gap-1.5"
        >
          {tabs.map((tab, idx) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`${baseId}-tab-${tab.id}`}
                aria-selected={isSelected}
                aria-controls={`${baseId}-panel-${tab.id}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  isSelected
                    ? "bg-sky-600 text-white shadow-sm"
                    : "surface-elevated hover:border-sky-500/50"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
                <span className="rounded-full bg-black/15 px-1.5 py-0.2 font-mono text-[10px]">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Panels */}
      <div className="scroller mt-3 min-h-0 flex-1 overflow-y-auto pr-1">
        {activeTab === "wms" && (
          <div
            role="tabpanel"
            id={`${baseId}-panel-wms`}
            aria-labelledby={`${baseId}-tab-wms`}
            className="space-y-4"
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <caption className="pb-2 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Returns QC Queue (Pune-West-FC-02)
                </caption>
                <thead>
                  <tr className="border-b border-slate-300/70 text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    <th scope="col" className="py-1.5 pr-2">Order</th>
                    <th scope="col" className="py-1.5 pr-2">SKU / Product</th>
                    <th scope="col" className="py-1.5 pr-2">Status</th>
                    <th scope="col" className="py-1.5">Bin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {dashboard?.wms.orders.map((order) => {
                    const isHold =
                      order.return_status.includes("HOLD") ||
                      order.return_status.includes("QUARANTIN");
                    const isApproved = order.return_status.includes("APPROVED");
                    return (
                      <tr key={order.order_id} className="align-top">
                        <td className="py-2 pr-2 font-mono font-bold">
                          #{order.order_id}
                          <div className="text-[10px] font-normal text-slate-500">
                            ₹{order.order_value_inr.toLocaleString("en-IN")}
                          </div>
                        </td>
                        <td className="py-2 pr-2">
                          <div className="font-semibold">{order.product_name}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {order.batch_code} · {order.seller_name}
                          </div>
                          <div className="mt-0.5 text-[11px] italic text-slate-600 dark:text-slate-300">
                            {order.qc_notes || order.return_reason}
                          </div>
                        </td>
                        <td className="py-2 pr-2">
                          <span
                            className={`inline-block rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                              isHold
                                ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                : isApproved
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            }`}
                          >
                            {order.return_status}
                          </span>
                        </td>
                        <td className="py-2 font-mono text-[11px]">
                          {order.bin_location}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto border-t border-slate-200 pt-3 dark:border-slate-800">
              <table className="w-full border-collapse text-left text-xs">
                <caption className="pb-2 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Inventory Batches &amp; Defect Rates
                </caption>
                <thead>
                  <tr className="border-b border-slate-300/70 text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    <th scope="col" className="py-1.5 pr-2">Batch</th>
                    <th scope="col" className="py-1.5 pr-2">Avail / Quar</th>
                    <th scope="col" className="py-1.5 pr-2">Defect %</th>
                    <th scope="col" className="py-1.5">State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {dashboard?.wms.batches.map((b) => (
                    <tr key={b.batch_code}>
                      <td className="py-2 pr-2 font-mono font-semibold">
                        {b.batch_code}
                      </td>
                      <td className="py-2 pr-2 font-mono">
                        {b.available_units} / {b.quarantined_units}
                      </td>
                      <td className="py-2 pr-2 font-mono">
                        {b.defect_rate_pct}%
                      </td>
                      <td className="py-2">
                        <span
                          className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                            b.status === "QUARANTINE_HOLD"
                              ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                              : b.status === "INSPECTION_REQUIRED"
                                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          }`}
                        >
                          {b.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "jira" && (
          <div
            role="tabpanel"
            id={`${baseId}-panel-jira`}
            aria-labelledby={`${baseId}-tab-jira`}
            className="space-y-2.5"
          >
            {dashboard?.tickets.map((t) => (
              <article
                key={t.ticket_key}
                className="surface-elevated rounded-xl p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sky-700 dark:text-sky-300">
                      {t.ticket_key}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        t.priority === "P0" || t.priority === "P1"
                          ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {t.priority}
                    </span>
                    <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] dark:bg-slate-700">
                      {t.status}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">
                    {t.category}
                  </span>
                </div>
                <h3 className="mt-1.5 font-bold">{t.summary}</h3>
                <p className="mt-1 text-slate-700 dark:text-slate-300">
                  {t.description}
                </p>
                {(t.order_id || t.seller_id) && (
                  <p className="mt-1.5 font-mono text-[10px] text-slate-500">
                    {t.order_id ? `Order #${t.order_id}` : ""}{" "}
                    {t.seller_id ? `· Seller ${t.seller_id}` : ""}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}

        {activeTab === "slack" && (
          <div
            role="tabpanel"
            id={`${baseId}-panel-slack`}
            aria-labelledby={`${baseId}-tab-slack`}
            className="space-y-2.5"
          >
            {dashboard?.slack.map((m) => (
              <article
                key={m.id}
                className="surface-elevated rounded-xl p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-violet-700 dark:text-violet-300">
                    {m.channel}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                      m.severity === "critical"
                        ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                        : m.severity === "warning"
                          ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                    }`}
                  >
                    {m.severity}
                  </span>
                </div>
                <p className="mt-1 text-[11px] font-semibold">
                  {m.sender}{" "}
                  <span className="font-normal text-slate-500 dark:text-slate-400">
                    ({m.role})
                  </span>
                </p>
                <p className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">
                  {m.message}
                </p>
              </article>
            ))}
          </div>
        )}

        {activeTab === "knowledge" && (
          <div
            role="tabpanel"
            id={`${baseId}-panel-knowledge`}
            aria-labelledby={`${baseId}-tab-knowledge`}
            className="space-y-2.5"
          >
            {dashboard?.knowledge.map((doc) => (
              <article
                key={doc.doc_id}
                className="surface-elevated rounded-xl p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      doc.source_type === "SHIFT_NOTE"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                    }`}
                  >
                    {doc.source_type}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {doc.source_ref}
                  </span>
                </div>
                <h3 className="mt-1.5 font-bold">{doc.title}</h3>
                <p className="mt-1 line-clamp-2 text-slate-700 dark:text-slate-300">
                  {doc.content}
                </p>
                <button
                  type="button"
                  onClick={() => openDocModal(doc)}
                  className="mt-2 min-h-8 text-[11px] font-semibold text-sky-600 hover:underline dark:text-sky-400"
                >
                  Inspect full source ({doc.doc_id})
                </button>
              </article>
            ))}
          </div>
        )}

        {activeTab === "conversations" && (
          <div
            role="tabpanel"
            id={`${baseId}-panel-conversations`}
            aria-labelledby={`${baseId}-tab-conversations`}
            className="space-y-3"
          >
            {user.role === "admin" ? (
              <div className="surface-elevated space-y-2 rounded-xl p-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                    Admin Audit View · All Operators &amp; Historical Sessions
                  </span>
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
                      {op === "ALL" ? "All Users" : op}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["ALL", "All Sessions"],
                      ["CURRENT", "Current Session"],
                      ["HISTORICAL", "Historical"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setScopeFilter(val)}
                      className={`min-h-8 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                        scopeFilter === val
                          ? "bg-amber-600 text-white"
                          : "border border-slate-300 dark:border-slate-700"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="surface-elevated rounded-xl p-2.5 text-xs text-slate-600 dark:text-slate-300">
                Operator scope: showing only <strong>{user.displayName}</strong>’s conversations from your <strong>current login session</strong>.
              </div>
            )}

            {filteredConversations.length === 0 ? (
              <div className="surface-elevated rounded-xl p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No conversations in this view yet. Start Live Voice to record a session.
              </div>
            ) : (
              filteredConversations.map((conv) => (
                <article
                  key={conv.id}
                  className="surface-elevated rounded-xl p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold">{conv.display_name}</span>
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] uppercase dark:bg-slate-700">
                        {conv.user_role}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          conv.is_current_session
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-slate-500/15 text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {conv.is_current_session ? "Current Session" : "Historical"}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500">
                      {conv.message_count} msgs
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-semibold">{conv.title}</h3>
                  <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                    Session {conv.id} · {new Date(conv.started_at).toLocaleString()}
                  </p>
                  <button
                    type="button"
                    onClick={() => openConversationModal(conv)}
                    className="mt-2 min-h-8 text-[11px] font-semibold text-sky-600 hover:underline dark:text-sky-400"
                  >
                    View transcript
                  </button>
                </article>
              ))
            )}
          </div>
        )}
      </div>

      {/* Native Accessible Modal Dialog for Inspecting Full Enterprise Docs or Conversation Transcripts */}
      <dialog
        ref={dialogRef}
        closedby="any"
        aria-labelledby={`${baseId}-dialog-title`}
        className="surface-card m-auto max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-2xl p-5 shadow-xl"
      >
        {selectedDoc && (
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="font-mono text-xs font-bold text-sky-600 dark:text-sky-400">
                  {selectedDoc.source_type} · {selectedDoc.source_ref}
                </span>
                <h1 id={`${baseId}-dialog-title`} className="mt-1 text-base font-bold">
                  {selectedDoc.title}
                </h1>
              </div>
              <form method="dialog">
                <button
                  type="submit"
                  className="min-h-9 rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold dark:border-slate-700"
                >
                  Close
                </button>
              </form>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              {selectedDoc.content}
            </p>
            <p className="mt-3 font-mono text-[11px] text-slate-500">
              Doc ID: {selectedDoc.doc_id} · Vector indexed:{" "}
              {selectedDoc.has_embedding ? "Yes (pgvector 768-d)" : "Pending key"}
            </p>
          </div>
        )}

        {selectedConv && (
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="font-mono text-xs font-bold text-sky-600 dark:text-sky-400">
                  {selectedConv.summary.display_name} ({selectedConv.summary.user_role}) ·{" "}
                  {selectedConv.summary.is_current_session ? "Current Session" : "Historical"}
                </span>
                <h1 id={`${baseId}-dialog-title`} className="mt-1 text-base font-bold">
                  {selectedConv.summary.title}
                </h1>
              </div>
              <form method="dialog">
                <button
                  type="submit"
                  className="min-h-9 rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold dark:border-slate-700"
                >
                  Close
                </button>
              </form>
            </div>

            <div className="mt-4 space-y-2">
              {selectedConv.loading && (
                <p className="text-xs text-slate-500">Loading transcript…</p>
              )}
              {selectedConv.error && (
                <p role="alert" className="text-xs font-semibold text-rose-600">
                  {selectedConv.error}
                </p>
              )}
              {!selectedConv.loading &&
                !selectedConv.error &&
                selectedConv.messages.length === 0 && (
                  <p className="text-xs text-slate-500">
                    No messages recorded in this session yet.
                  </p>
                )}
              {selectedConv.messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl px-3 py-2 text-xs ${
                    m.role === "user"
                      ? "bg-sky-600/15"
                      : m.role === "tool"
                        ? "bg-amber-500/10 font-mono text-[11px]"
                        : "surface-elevated"
                  }`}
                >
                  <div className="mb-0.5 flex items-center justify-between text-[10px] font-bold uppercase opacity-75">
                    <span>{m.role}</span>
                    <span>{new Date(m.created_at).toLocaleTimeString()}</span>
                  </div>
                  <p className="whitespace-pre-wrap">{m.content}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </dialog>
    </aside>
  );
}
