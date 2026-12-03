export type OpsMode = "returns_qc" | "last_mile" | "seller_catalog";

export interface CatalogSubmission {
  submission_id: string;
  seller_id: string;
  seller_name: string;
  field_rep_name: string;
  sku_title: string;
  category: string;
  hsn_code: string;
  gst_rate_pct: number;
  hazmat_flag: boolean;
  rejection_reason: string;
  compliance_status: string;
  compliance_notes: string;
  updated_at: string;
}

export interface LastMileDelivery {
  tracking_id: string;
  order_id: string;
  rider_name: string;
  route_zone: string;
  customer_name: string;
  product_name: string;
  category: string;
  payment_mode: string;
  amount_inr: number;
  exception_type: string;
  delivery_status: string;
  open_box_otp: string | null;
  upi_payment_link: string | null;
  rider_notes: string;
  updated_at: string;
}

export interface AuthUser {
  id: number;
  username: string;
  displayName: string;
  role: "admin" | "operator";
  hubLocation: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  started_at: string;
  ended_at: string | null;
  username: string;
  display_name: string;
  user_role: "admin" | "operator";
  is_current_session: boolean;
  message_count: number;
}

export interface ConversationDetailMessage {
  id: number;
  conversation_id: string;
  role: "user" | "agent" | "system" | "tool";
  content: string;
  created_at: string;
}

export interface WmsOrder {
  order_id: string;
  customer_name: string;
  sku: string;
  product_name: string;
  category: string;
  seller_id: string;
  seller_name: string;
  order_value_inr: number;
  delivery_date: string;
  return_reason: string;
  return_status: string;
  serial_expected: string | null;
  batch_code: string;
  bin_location: string;
  qc_notes: string;
  updated_at: string;
}

export interface InventoryBatch {
  batch_code: string;
  sku: string;
  product_name: string;
  seller_id: string;
  hub_location: string;
  total_units: number;
  available_units: number;
  quarantined_units: number;
  defect_rate_pct: string | number;
  status: string;
  updated_at: string;
}

export interface JiraTicket {
  id: number;
  ticket_key: string;
  summary: string;
  description: string;
  priority: string;
  category: string;
  status: string;
  order_id: string | null;
  seller_id: string | null;
  cited_sources: string[];
  external_url: string | null;
  created_at: string;
}

export interface SlackMessage {
  id: number;
  channel: string;
  sender: string;
  role: string;
  message: string;
  severity: "info" | "warning" | "critical";
  order_id: string | null;
  external_synced: boolean;
  created_at: string;
}

export interface KnowledgeChunk {
  doc_id: string;
  title: string;
  source_type: string;
  source_ref: string;
  category: string;
  content: string;
  has_embedding?: boolean;
  created_at?: string;
}

export interface CitationItem {
  docId: string;
  title: string;
  sourceType: string;
  sourceRef: string;
  score: number;
  content: string;
}

export interface AuditEvent {
  id: number;
  session_id: string;
  event_type: string;
  summary: string;
  latency_ms: number | null;
  username?: string | null;
  display_name?: string | null;
  user_role?: string | null;
  created_at: string;
}

export interface OperatorMetricBreakdown {
  id: number;
  username: string;
  display_name: string;
  role: "admin" | "operator";
  voice_turns: number;
  avg_latency_ms: number | null;
  actions_executed: number;
  notes_captured: number;
  estimated_minutes_saved: number;
  est_cost_per_query_inr: string;
}

export interface TelemetrySummary {
  avgLatencyMs: number | null;
  voiceTurns: number;
  actionsExecuted: number;
  notesCaptured: number;
  estimatedMinutesSaved: number;
  estCostPerQueryInr: string;
  operatorBreakdown?: OperatorMetricBreakdown[];
  recentEvents: AuditEvent[];
}

export interface DashboardPayload {
  wms: {
    orders: WmsOrder[];
    batches: InventoryBatch[];
    qcLogs: Array<{
      id: number;
      order_id: string;
      decision: string;
      reason: string;
      created_at: string;
    }>;
  };
  deliveries: LastMileDelivery[];
  catalog: CatalogSubmission[];
  tickets: JiraTicket[];
  slack: SlackMessage[];
  knowledge: KnowledgeChunk[];
  telemetry: TelemetrySummary;
}

export interface TranscriptMessage {
  id: string;
  role: "user" | "agent" | "system";
  text: string;
  timestamp: string;
}

export interface ToolActivity {
  id: string;
  name: string;
  status: "running" | "done" | "error";
  summary?: string;
  args?: Record<string, unknown>;
  timestamp: string;
}

export interface PendingConfirmationAction {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  summary: string;
  proposedAt: number;
}
