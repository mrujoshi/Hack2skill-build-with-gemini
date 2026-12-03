CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS orders (
  order_id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  sku TEXT NOT NULL,
  product_name TEXT NOT NULL,
  category TEXT NOT NULL,
  seller_id TEXT NOT NULL,
  seller_name TEXT NOT NULL,
  order_value_inr INTEGER NOT NULL,
  delivery_date DATE NOT NULL,
  return_reason TEXT NOT NULL,
  return_status TEXT NOT NULL DEFAULT 'PENDING_QC',
  serial_expected TEXT,
  batch_code TEXT NOT NULL,
  bin_location TEXT NOT NULL,
  qc_notes TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_batches (
  batch_code TEXT PRIMARY KEY,
  sku TEXT NOT NULL,
  product_name TEXT NOT NULL,
  seller_id TEXT NOT NULL,
  hub_location TEXT NOT NULL,
  total_units INTEGER NOT NULL,
  available_units INTEGER NOT NULL,
  quarantined_units INTEGER NOT NULL DEFAULT 0,
  defect_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS qc_logs (
  id SERIAL PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(order_id),
  sku TEXT NOT NULL,
  decision TEXT NOT NULL,
  reason TEXT NOT NULL,
  inspector_note TEXT DEFAULT '',
  language_detected TEXT DEFAULT 'mixed',
  confirmed_by_voice BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS jira_tickets (
  id SERIAL PRIMARY KEY,
  ticket_key TEXT UNIQUE NOT NULL,
  summary TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'P2',
  category TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  order_id TEXT,
  seller_id TEXT,
  cited_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  external_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS slack_messages (
  id SERIAL PRIMARY KEY,
  channel TEXT NOT NULL,
  sender TEXT NOT NULL,
  role TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  order_id TEXT,
  external_synced BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id SERIAL PRIMARY KEY,
  doc_id TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_ref TEXT NOT NULL,
  category TEXT NOT NULL,
  content TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  embedding vector(768),
  search_tsv tsvector GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(title, '') || ' ' || coalesce(source_ref, '') || ' ' || coalesce(content, ''))
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_tsv ON knowledge_chunks USING GIN (search_tsv);
CREATE INDEX IF NOT EXISTS idx_knowledge_embedding ON knowledge_chunks USING hnsw (embedding vector_cosine_ops);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  session_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  latency_ms INTEGER,
  language_mix TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'operator')),
  password_hash TEXT NOT NULL,
  hub_location TEXT NOT NULL DEFAULT 'Pune-West-FC-02',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS auth_session_token TEXT;
CREATE INDEX IF NOT EXISTS idx_audit_user_session ON audit_logs(user_id, auth_session_token);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS conversation_sessions (
  id TEXT PRIMARY KEY,
  auth_session_token TEXT NOT NULL REFERENCES auth_sessions(token) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Returns QC Voice Session',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS conversation_messages (
  id SERIAL PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversation_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'agent', 'system', 'tool')),
  content TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conv_sessions_user ON conversation_sessions(user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_conv_messages_conv ON conversation_messages(conversation_id, id ASC);

CREATE TABLE IF NOT EXISTS last_mile_deliveries (
  tracking_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  rider_name TEXT NOT NULL,
  route_zone TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  product_name TEXT NOT NULL,
  category TEXT NOT NULL,
  payment_mode TEXT NOT NULL,
  amount_inr INTEGER NOT NULL,
  exception_type TEXT NOT NULL,
  delivery_status TEXT NOT NULL DEFAULT 'OUT_FOR_DELIVERY',
  open_box_otp TEXT,
  upi_payment_link TEXT,
  rider_notes TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS seller_catalog_submissions (
  submission_id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL,
  seller_name TEXT NOT NULL,
  field_rep_name TEXT NOT NULL,
  sku_title TEXT NOT NULL,
  category TEXT NOT NULL,
  hsn_code TEXT NOT NULL,
  gst_rate_pct INTEGER NOT NULL,
  hazmat_flag BOOLEAN NOT NULL DEFAULT FALSE,
  rejection_reason TEXT NOT NULL,
  compliance_status TEXT NOT NULL DEFAULT 'BLOCKED_COMPLIANCE',
  compliance_notes TEXT DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
