import { useEffect, useState } from "react";
import { MessageSquare } from "lucide-react";
import type {
  ConversationDetailMessage,
  ConversationSummary,
} from "../types/ops";

interface AdminChatsViewProps {
  conversations: ConversationSummary[];
}

export function AdminChatsView({ conversations }: AdminChatsViewProps) {
  const [operatorFilter, setOperatorFilter] = useState<string>("ALL");
  const [scopeFilter, setScopeFilter] = useState<"ALL" | "CURRENT" | "HISTORICAL">("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(
    conversations[0]?.id ?? null
  );
  const [messages, setMessages] = useState<ConversationDetailMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = conversations.filter((c) => {
    if (
      operatorFilter !== "ALL" &&
      c.username.toLowerCase() !== operatorFilter.toLowerCase()
    ) {
      return false;
    }
    if (scopeFilter === "CURRENT" && !c.is_current_session) return false;
    if (scopeFilter === "HISTORICAL" && c.is_current_session) return false;
    return true;
  });

  const activeConv =
    filtered.find((c) => c.id === selectedId) ?? filtered[0] ?? null;

  useEffect(() => {
    if (!activeConv) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/conversations/${encodeURIComponent(activeConv.id)}/messages`, {
      credentials: "include",
    })
      .then(async (res) => {
        const data = (await res.json()) as {
          messages?: ConversationDetailMessage[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setError(data.error || "Failed to load transcript");
          setMessages([]);
          return;
        }
        setMessages(data.messages || []);
      })
      .catch(() => {
        if (!cancelled) setError("Network error loading transcript");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeConv?.id]);

  return (
    <section
      aria-labelledby="admin-chats-heading"
      className="grid h-full min-h-0 grid-cols-1 gap-2.5 lg:grid-cols-12"
    >
      {/* Left: Filterable Conversation List */}
      <div className="surface-card flex min-h-0 flex-col rounded-xl p-3 shadow-sm lg:col-span-5">
        <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <h2 id="admin-chats-heading" className="text-base font-bold">
              All Operator Conversations
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Current active sessions and historical transcripts across all operators.
          </p>

          <div className="mt-3 flex flex-wrap gap-1.5">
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

          <div className="mt-2 flex flex-wrap gap-1.5">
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

        <div className="scroller mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <div className="surface-elevated rounded-xl p-4 text-center text-xs text-slate-500">
              No conversations match the current filter.
            </div>
          ) : (
            filtered.map((conv) => {
              const isSelected = activeConv?.id === conv.id;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedId(conv.id)}
                  aria-pressed={isSelected}
                  className={`block w-full rounded-xl p-3 text-left text-xs transition ${
                    isSelected
                      ? "border-2 border-sky-500 bg-sky-500/10"
                      : "surface-elevated hover:border-sky-500/50"
                  }`}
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
                  <div className="mt-1.5 font-semibold">{conv.title}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                    Session {conv.id} · {new Date(conv.started_at).toLocaleString()}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right: Selected Transcript Detail */}
      <div className="surface-card flex min-h-0 flex-col rounded-xl p-3 shadow-sm lg:col-span-7">
        {activeConv ? (
          <>
            <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-sky-600 dark:text-sky-400">
                  {activeConv.display_name} ({activeConv.user_role}) ·{" "}
                  {activeConv.is_current_session ? "Current Session" : "Historical"}
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  {new Date(activeConv.started_at).toLocaleString()}
                </span>
              </div>
              <h3 className="mt-1 text-base font-bold">{activeConv.title}</h3>
            </div>

            <div className="scroller mt-3 min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
              {loading && (
                <p className="text-xs text-slate-500">Loading transcript…</p>
              )}
              {error && (
                <p role="alert" className="text-xs font-semibold text-rose-600">
                  {error}
                </p>
              )}
              {!loading && !error && messages.length === 0 && (
                <p className="py-8 text-center text-xs text-slate-500">
                  No messages recorded in this session yet.
                </p>
              )}
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    m.role === "user"
                      ? "ml-8 bg-sky-600/15"
                      : m.role === "tool"
                        ? "bg-amber-500/10 font-mono text-[11px]"
                        : "surface-elevated mr-8"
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
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center text-xs text-slate-500">
            Select a conversation to inspect its transcript.
          </div>
        )}
      </div>
    </section>
  );
}
