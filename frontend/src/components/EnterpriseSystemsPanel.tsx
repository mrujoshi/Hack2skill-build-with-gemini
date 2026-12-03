import { useEffect, useId, useRef, useState } from "react";
import {
  Database,
  Hash,
  Package,
  Store,
  Ticket,
  Truck,
} from "lucide-react";
import type {
  DashboardPayload,
  KnowledgeChunk,
  OpsMode,
} from "../types/ops";

interface EnterpriseSystemsPanelProps {
  mode: OpsMode;
  dashboard: DashboardPayload | null;
}

type TabId = "wms" | "deliveries" | "catalog" | "jira" | "slack" | "knowledge";

export function EnterpriseSystemsPanel({
  mode,
  dashboard,
}: EnterpriseSystemsPanelProps) {
  const [activeTab, setActiveTab] = useState<TabId>("wms");

  useEffect(() => {
    setActiveTab(
      mode === "last_mile"
        ? "deliveries"
        : mode === "seller_catalog"
          ? "catalog"
          : "wms"
    );
  }, [mode]);
  const [selectedDoc, setSelectedDoc] = useState<KnowledgeChunk | null>(null);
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
      id: "deliveries",
      label: "Deliveries",
      count: dashboard?.deliveries?.length ?? 0,
      icon: Truck,
    },
    {
      id: "catalog",
      label: "Catalog",
      count: dashboard?.catalog?.length ?? 0,
      icon: Store,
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
  ];

  const openDocModal = (doc: KnowledgeChunk) => {
    setSelectedDoc(doc);
    dialogRef.current?.showModal();
  };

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
      className="surface-card flex h-full min-h-0 flex-col rounded-xl p-3 shadow-sm"
    >
      <div className="border-b border-slate-200 pb-2 dark:border-slate-800">
        <h2 id="systems-heading" className="text-base font-bold">
          Connected Enterprise Systems
        </h2>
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
      <div className="scroller mt-3 max-h-[65vh] min-h-0 flex-1 overflow-y-auto pr-1 lg:max-h-none">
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

        {activeTab === "deliveries" && (
          <div
            role="tabpanel"
            id={`${baseId}-panel-deliveries`}
            aria-labelledby={`${baseId}-tab-deliveries`}
            className="overflow-x-auto"
          >
            <table className="w-full border-collapse text-left text-xs">
              <caption className="pb-2 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Last-Mile Delivery Exceptions (Pune Fleet)
              </caption>
              <thead>
                <tr className="border-b border-slate-300/70 text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  <th scope="col" className="py-1.5 pr-2">Tracking</th>
                  <th scope="col" className="py-1.5 pr-2">Item / Rider</th>
                  <th scope="col" className="py-1.5 pr-2">Status</th>
                  <th scope="col" className="py-1.5">Zone</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {dashboard?.deliveries?.map((d) => {
                  const isHold =
                    d.delivery_status.includes("HOLD") ||
                    d.delivery_status.includes("REVERSE");
                  const isDone =
                    d.delivery_status.includes("UPI_LINK") ||
                    d.delivery_status.includes("DELIVERED");
                  return (
                    <tr key={d.tracking_id} className="align-top">
                      <td className="py-2 pr-2 font-mono font-bold">
                        {d.tracking_id}
                        <div className="text-[10px] font-normal text-slate-500">
                          #{d.order_id} · ₹{d.amount_inr.toLocaleString("en-IN")}
                        </div>
                        <div className="text-[10px] font-normal text-slate-500">
                          {d.payment_mode}
                        </div>
                      </td>
                      <td className="py-2 pr-2">
                        <div className="font-semibold">{d.product_name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Rider: {d.rider_name} · {d.exception_type}
                        </div>
                        <div className="mt-0.5 text-[11px] italic text-slate-600 dark:text-slate-300">
                          {d.rider_notes}
                        </div>
                        {d.upi_payment_link && (
                          <div className="mt-1 truncate font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                            UPI: {d.upi_payment_link}
                          </div>
                        )}
                      </td>
                      <td className="py-2 pr-2">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                            isHold
                              ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                              : isDone
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {d.delivery_status}
                        </span>
                      </td>
                      <td className="py-2 font-mono text-[11px]">
                        {d.route_zone}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === "catalog" && (
          <div
            role="tabpanel"
            id={`${baseId}-panel-catalog`}
            aria-labelledby={`${baseId}-tab-catalog`}
            className="overflow-x-auto"
          >
            <table className="w-full border-collapse text-left text-xs">
              <caption className="pb-2 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                MSME Seller Catalog &amp; Compliance Queue
              </caption>
              <thead>
                <tr className="border-b border-slate-300/70 text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  <th scope="col" className="py-1.5 pr-2">ID</th>
                  <th scope="col" className="py-1.5 pr-2">Seller / SKU</th>
                  <th scope="col" className="py-1.5 pr-2">HSN / GST</th>
                  <th scope="col" className="py-1.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {dashboard?.catalog?.map((c) => {
                  const isFastTrack =
                    c.compliance_status.includes("FAST_TRACK") ||
                    c.compliance_status.includes("APPROVED");
                  const isBlocked = c.compliance_status.includes("BLOCKED");
                  return (
                    <tr key={c.submission_id} className="align-top">
                      <td className="py-2 pr-2 font-mono font-bold">
                        {c.submission_id}
                        <div className="text-[10px] font-normal text-slate-500">
                          Rep: {c.field_rep_name}
                        </div>
                      </td>
                      <td className="py-2 pr-2">
                        <div className="font-semibold">{c.sku_title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {c.seller_name} ({c.seller_id})
                        </div>
                        <div className="mt-0.5 text-[11px] italic text-slate-600 dark:text-slate-300">
                          {c.compliance_notes || c.rejection_reason}
                        </div>
                      </td>
                      <td className="py-2 pr-2 font-mono text-[11px]">
                        <div>{c.hsn_code}</div>
                        <div className="text-[10px] text-slate-500">
                          {c.gst_rate_pct}% GST
                          {c.hazmat_flag ? " · HAZMAT" : ""}
                        </div>
                      </td>
                      <td className="py-2">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                            isBlocked
                              ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                              : isFastTrack
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {c.compliance_status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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
      </div>

      {/* Native Accessible Modal Dialog for Inspecting Full Enterprise Docs */}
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
      </dialog>
    </aside>
  );
}
