import { useId } from "react";
import {
  ClipboardList,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
} from "lucide-react";

export type AdminView = "live" | "chats" | "audit";

interface AdminSidebarProps {
  activeView: AdminView;
  onSelectView: (view: AdminView) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  chatsCount: number;
  auditCount: number;
}

export function AdminSidebar({
  activeView,
  onSelectView,
  collapsed,
  onToggleCollapse,
  chatsCount,
  auditCount,
}: AdminSidebarProps) {
  const menuId = useId();

  const items: Array<{
    id: AdminView;
    label: string;
    count?: number;
    icon: typeof Radio;
  }> = [
    { id: "live", label: "Live Ops", icon: Radio },
    { id: "chats", label: "All Chats", count: chatsCount, icon: MessageSquare },
    { id: "audit", label: "Audit Trail", count: auditCount, icon: ClipboardList },
  ];

  return (
    <nav
      aria-label="Admin navigation"
      className={`surface-card flex shrink-0 flex-col rounded-xl p-2 shadow-sm transition-[width] duration-150 ${
        collapsed ? "lg:w-14" : "lg:w-44"
      }`}
    >
      <div
        className={`flex items-center border-b border-slate-200 pb-2.5 dark:border-slate-800 ${
          collapsed ? "justify-center" : "justify-between px-1"
        }`}
      >
        {!collapsed && (
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Admin Menu
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          aria-controls={menuId}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          )}
          <span className="visually-hidden">
            {collapsed ? "Expand admin sidebar" : "Collapse admin sidebar"}
          </span>
        </button>
      </div>

      <ul
        id={menuId}
        className="mt-2.5 flex flex-row gap-1.5 lg:flex-col"
      >
        {items.map((item) => {
          const Icon = item.icon;
          const isCurrent = activeView === item.id;
          return (
            <li key={item.id} className="flex-1 lg:flex-none">
              <button
                type="button"
                aria-current={isCurrent ? "page" : undefined}
                onClick={() => onSelectView(item.id)}
                className={`flex min-h-10 w-full items-center rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                  collapsed ? "justify-center" : "justify-between gap-2"
                } ${
                  isCurrent
                    ? "border-l-4 border-l-sky-300 bg-sky-600 text-white shadow-sm"
                    : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {!collapsed ? (
                    <span>{item.label}</span>
                  ) : (
                    <span className="visually-hidden">{item.label}</span>
                  )}
                </span>
                {!collapsed && typeof item.count === "number" && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                      isCurrent
                        ? "bg-white/20 text-white"
                        : "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
