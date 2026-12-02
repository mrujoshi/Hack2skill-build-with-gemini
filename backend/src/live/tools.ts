import { Type, type FunctionDeclaration } from "@google/genai";
import {
  captureShiftNote,
  searchEnterpriseKnowledge,
  type KnowledgeResult,
} from "../services/knowledgeService.js";
import { lookupOrderAndBatch, updateOrderQcStatus } from "../services/wmsService.js";
import {
  lookupDelivery,
  resolveDeliveryException,
} from "../services/deliveryService.js";
import { createJiraTicket } from "../services/ticketService.js";
import { postSlackAlert } from "../services/slackService.js";
import { recordAuditEvent } from "../services/auditService.js";

export const liveToolDeclarations: FunctionDeclaration[] = [
  {
    name: "lookup_order_and_batch",
    description:
      "Look up live order details, expected serial number, seller info, return status, and inventory batch defect rate from the WMS/OMS database by Order ID (e.g. 88412), SKU, or Batch Code.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        identifier: {
          type: Type.STRING,
          description: "Order ID (like 88412), SKU (like SKU-SNY-700N), or Batch Code (like BATCH-PM-09).",
        },
      },
      required: ["identifier"],
    },
  },
  {
    name: "search_enterprise_knowledge",
    description:
      "Search English enterprise SOPs, Slack ops threads, historical Jira tickets, and captured shift notes using hybrid semantic + keyword search. Always pass a clear English query even if the user spoke Hindi or Marathi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        english_query: {
          type: Type.STRING,
          description:
            "Canonical English search query (e.g., 'opened seal earbuds serial number mismatch fraud SOP').",
        },
        source_type: {
          type: Type.STRING,
          description:
            "Optional filter: ALL, SOP_DOC, SLACK_THREAD, JIRA_HISTORY, or SHIFT_NOTE.",
        },
      },
      required: ["english_query"],
    },
  },
  {
    name: "update_order_qc_status",
    description:
      "Update an order's return QC status and physical bin location in the WMS database and optionally quarantine batch units. ONLY call after spoken read-back confirmation from the operator.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        order_id: { type: Type.STRING, description: "Order ID to update, e.g. 88412." },
        return_status: {
          type: Type.STRING,
          description:
            "New status: APPROVED_REFUND, APPROVED_REFUND_DAMAGED, HOLD_FRAUD_REVIEW, QUARANTINED, DEFECTIVE_RTV, or REJECTED_RETURN.",
        },
        bin_location: {
          type: Type.STRING,
          description:
            "Target warehouse bin, e.g. QUARANTINE-BAY-Q9, RESTOCK_B_GRADE, RESTOCK_GRADE_A, COLD-DISPOSAL-01, or RTV-BAY-02.",
        },
        reason: { type: Type.STRING, description: "Concise English QC decision reason." },
        inspector_note: { type: Type.STRING, description: "Optional physical inspection observation." },
        language_detected: {
          type: Type.STRING,
          description: "Language(s) spoken by the operator, e.g. Hinglish, Marathi+Hindi, English.",
        },
        quarantine_entire_batch: {
          type: Type.BOOLEAN,
          description: "Set true only if SOP requires quarantining the full inventory batch (e.g. defect rate >= 4%).",
        },
      },
      required: ["order_id", "return_status", "bin_location", "reason"],
    },
  },
  {
    name: "create_jira_ticket",
    description:
      "Create an escalation ticket in the Jira Ops Queue for vendor fraud, batch defects, or cold-chain breaches. ONLY call after spoken confirmation from the operator.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING, description: "Short ticket title in English." },
        description: { type: Type.STRING, description: "Detailed findings and recommended next action." },
        priority: { type: Type.STRING, description: "P0, P1, P2, or P3." },
        category: {
          type: Type.STRING,
          description: "VENDOR_FRAUD, BATCH_DEFECT, COLD_CHAIN_BREACH, QC_ESCALATION, or DAMAGED_TRANSIT.",
        },
        order_id: { type: Type.STRING, description: "Related order ID if applicable." },
        seller_id: { type: Type.STRING, description: "Related seller ID if applicable." },
        cited_sources: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "SOP or Slack source references supporting this escalation.",
        },
      },
      required: ["summary", "description", "priority", "category"],
    },
  },
  {
    name: "post_slack_alert",
    description:
      "Post a real-time alert message to a hub Slack ops channel (e.g. #returns-fraud-alerts, #pune-fc-floor, #shift-handover). ONLY call after spoken confirmation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        channel: {
          type: Type.STRING,
          description: "Target Slack channel, e.g. #returns-fraud-alerts or #pune-fc-floor.",
        },
        message: { type: Type.STRING, description: "Clear alert message for the shift team." },
        severity: { type: Type.STRING, description: "info, warning, or critical." },
        order_id: { type: Type.STRING, description: "Optional order ID referenced in the alert." },
      },
      required: ["channel", "message", "severity"],
    },
  },
  {
    name: "save_shift_knowledge_note",
    description:
      "Capture an operator's spoken field observation or workaround directly into the organization's pgvector knowledge base so future shifts can retrieve it in any language.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: "Short English title for the shift note." },
        observation: {
          type: Type.STRING,
          description: "Clear English summary of the operator's spoken observation, including SKU/seller/bay details.",
        },
        category: {
          type: Type.STRING,
          description: "Category such as electronics_audio, fmcg_perishable, apparel, or warehouse_equipment.",
        },
      },
      required: ["title", "observation", "category"],
    },
  },
  {
    name: "lookup_delivery_exception",
    description:
      "Look up live last-mile delivery status, open-box OTP requirement, COD/prepaid mode, rider name, route zone, and doorstep exception details by tracking ID (e.g. DLV-4091), order ID (e.g. 88501), or rider name.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        identifier: {
          type: Type.STRING,
          description: "Tracking ID (like DLV-4091), order ID (like 88501), or rider name.",
        },
      },
      required: ["identifier"],
    },
  },
  {
    name: "resolve_delivery_exception",
    description:
      "Update a last-mile delivery status (e.g. UPI_LINK_SENT, REVERSE_PICKUP_SCHEDULED, EXCEPTION_HOLD, RESCHEDULED, DELIVERED_VERIFIED) and optionally generate/resend an official UPI payment link. ONLY call after spoken confirmation from the user.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        tracking_id: {
          type: Type.STRING,
          description: "Tracking ID (e.g. DLV-4091) or order ID.",
        },
        delivery_status: {
          type: Type.STRING,
          description:
            "New status: UPI_LINK_SENT, REVERSE_PICKUP_SCHEDULED, EXCEPTION_HOLD, RESCHEDULED, or DELIVERED_VERIFIED.",
        },
        rider_notes: {
          type: Type.STRING,
          description: "Concise English resolution summary for dispatch logs.",
        },
        resend_upi_link: {
          type: Type.BOOLEAN,
          description: "Set true when triggering official OpsVoice UPI payment link resend for COD disputes.",
        },
      },
      required: ["tracking_id", "delivery_status", "rider_notes"],
    },
  },
];

export interface ToolExecutionOutcome {
  result: Record<string, unknown>;
  citations?: KnowledgeResult[];
  mutatedSystems: boolean;
  actionSummary?: string;
}

export async function executeLiveTool(
  sessionId: string,
  name: string,
  args: Record<string, unknown>
): Promise<ToolExecutionOutcome> {
  const startedAt = Date.now();
  let outcome: ToolExecutionOutcome;

  switch (name) {
    case "lookup_order_and_batch": {
      const identifier = String(args.identifier || "");
      const data = await lookupOrderAndBatch(identifier);
      outcome = { result: data, mutatedSystems: false };
      break;
    }

    case "lookup_delivery_exception": {
      const identifier = String(args.identifier || "");
      const data = await lookupDelivery(identifier);
      outcome = { result: data, mutatedSystems: false };
      break;
    }

    case "resolve_delivery_exception": {
      const resolved = await resolveDeliveryException({
        trackingId: String(args.tracking_id),
        deliveryStatus: String(args.delivery_status),
        riderNotes: String(args.rider_notes),
        resendUpiLink: Boolean(args.resend_upi_link),
      });
      outcome = {
        result: resolved,
        mutatedSystems: true,
        actionSummary: resolved.generatedPaymentLink
          ? `Dispatch updated ${resolved.delivery.tracking_id} -> ${args.delivery_status} (UPI link sent)`
          : `Dispatch updated ${resolved.delivery.tracking_id} -> ${args.delivery_status}`,
      };
      break;
    }

    case "search_enterprise_knowledge": {
      const query = String(args.english_query || "");
      const sourceType = args.source_type ? String(args.source_type) : undefined;
      const matches = await searchEnterpriseKnowledge(query, sourceType, 4);
      outcome = {
        result: {
          query,
          matchCount: matches.length,
          matches: matches.map((m) => ({
            docId: m.docId,
            title: m.title,
            sourceType: m.sourceType,
            sourceRef: m.sourceRef,
            score: m.score,
            content: m.content,
          })),
        },
        citations: matches,
        mutatedSystems: false,
      };
      break;
    }

    case "update_order_qc_status": {
      const updated = await updateOrderQcStatus({
        orderId: String(args.order_id),
        returnStatus: String(args.return_status),
        binLocation: String(args.bin_location),
        reason: String(args.reason),
        inspectorNote: args.inspector_note ? String(args.inspector_note) : undefined,
        languageDetected: args.language_detected ? String(args.language_detected) : undefined,
        quarantineEntireBatch: Boolean(args.quarantine_entire_batch),
      });
      outcome = {
        result: updated,
        mutatedSystems: true,
        actionSummary: `WMS updated Order #${args.order_id} -> ${args.return_status} (${args.bin_location})`,
      };
      break;
    }

    case "create_jira_ticket": {
      const priority = (["P0", "P1", "P2", "P3"].includes(String(args.priority))
        ? String(args.priority)
        : "P2") as "P0" | "P1" | "P2" | "P3";
      const category = (
        [
          "VENDOR_FRAUD",
          "BATCH_DEFECT",
          "COLD_CHAIN_BREACH",
          "QC_ESCALATION",
          "DAMAGED_TRANSIT",
        ].includes(String(args.category))
          ? String(args.category)
          : "QC_ESCALATION"
      ) as
        | "VENDOR_FRAUD"
        | "BATCH_DEFECT"
        | "COLD_CHAIN_BREACH"
        | "QC_ESCALATION"
        | "DAMAGED_TRANSIT";

      const created = await createJiraTicket({
        summary: String(args.summary),
        description: String(args.description),
        priority,
        category,
        orderId: args.order_id ? String(args.order_id) : undefined,
        sellerId: args.seller_id ? String(args.seller_id) : undefined,
        citedSources: Array.isArray(args.cited_sources)
          ? args.cited_sources.map(String)
          : [],
      });
      outcome = {
        result: created,
        mutatedSystems: true,
        actionSummary: `Jira ${created.ticket.ticket_key} (${priority}) created: ${args.summary}`,
      };
      break;
    }

    case "post_slack_alert": {
      const severity = (["info", "warning", "critical"].includes(String(args.severity))
        ? String(args.severity)
        : "warning") as "info" | "warning" | "critical";
      const posted = await postSlackAlert({
        channel: String(args.channel || "#pune-fc-floor"),
        message: String(args.message),
        severity,
        orderId: args.order_id ? String(args.order_id) : undefined,
      });
      outcome = {
        result: posted,
        mutatedSystems: true,
        actionSummary: `Slack alert posted to ${posted.slackMessage.channel} [${severity}]`,
      };
      break;
    }

    case "save_shift_knowledge_note": {
      const saved = await captureShiftNote({
        title: String(args.title),
        observation: String(args.observation),
        category: String(args.category || "warehouse_ops"),
      });
      await recordAuditEvent({
        sessionId,
        eventType: "KNOWLEDGE_CAPTURED",
        summary: `Captured shift note ${saved.docId}: ${saved.title}`,
        latencyMs: Date.now() - startedAt,
        metadata: { docId: saved.docId },
      });
      outcome = {
        result: { success: true, note: saved },
        citations: [saved],
        mutatedSystems: true,
        actionSummary: `Shift note ${saved.docId} embedded & indexed into pgvector`,
      };
      break;
    }

    default:
      outcome = {
        result: { error: `Unknown tool: ${name}` },
        mutatedSystems: false,
      };
  }

  await recordAuditEvent({
    sessionId,
    eventType: outcome.mutatedSystems ? "ACTION_EXECUTED" : "TOOL_CALL",
    summary: outcome.actionSummary || `Executed ${name}`,
    latencyMs: Date.now() - startedAt,
    metadata: { tool: name, args },
  });

  return outcome;
}
