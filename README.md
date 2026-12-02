# OpsVoice Copilot — Tri-Lingual Voice-to-Voice Knowledge & Decision Agent for E-Commerce

Real-time hands-free **Returns Quality-Check (QC) & Dark-Store Inventory Copilot** built for the **Hack2Skill — Build with Google Gemini** hackathon using the **Gemini Live API** (`gemini-3.1-flash-live-preview`), **Node.js/TypeScript**, **React + Vite**, and **PostgreSQL + `pgvector`**.

---

## 1. Problem & Operational Context

- **Target User & Setting:** Returns QC associates (`operator`) and shift leads/supervisors (`admin`) at an e-commerce fulfillment hub (`Pune-West-FC-02`) standing at noisy inspection bays with physical packages in hand.
- **Operational Friction:** Associates encounter damaged, opened, or suspect returns and have to stop inspecting to piece together **English SOPs**, **Slack fraud alerts**, **historical Jira tickets**, and **WMS/OMS records** across multiple tools before updating inventory or filing escalations.
- **Hands-Free Resolution Path:**
  1. Associate speaks naturally in **English, Hindi, Marathi, Hinglish, or Hindi+Marathi+English code-mixed speech**.
  2. **Gemini Live API** processes native audio directly (supporting mid-sentence interruptions/barge-in), extracts canonical English operational search terms, and executes hybrid semantic + keyword retrieval across SOPs, Slack threads, Jira history, and shift notes.
  3. Agent synthesizes findings, cites exact sources, speaks a **mandatory read-back confirmation**, and—upon verbal approval—executes atomic PostgreSQL transactions (and optional cloud mirrors to Slack/Jira).
- **Commercial Viability & Unit Economics:**
  - Reduces multi-system exception resolution from ~4.5 minutes to < 30 seconds hands-free.
  - Prevents high-value swap-fraud shrinkage (e.g., catching ₹7,990 earbuds serial mismatches before auto-refund).
  - Estimated query cost: ~₹0.42/query vs. ₹35+ in manual supervisor escalation & shrinkage risk.

---

## 2. Architecture

### Conceptual System Architecture

```mermaid
flowchart TB
    User(["Warehouse Operator / Hub Admin\n(English, Hindi, Marathi, Code-Mixed)"])

    subgraph Client["Web Application (Browser)"]
        AuthUI["Sign-In & Theme Experience"]
        VoiceUI["Live Voice Copilot Workspace\n(Transcript, Controls & Noise Simulator)"]
        AudioEngine["Real-Time Audio Engine\n(16kHz Capture, 24kHz Playback & Barge-In)"]
        GroundUI["Grounding & Decision Trace View"]
        OpsUI["Enterprise Ops Dashboard\n(Orders, Batches, Deliveries, Tickets, Alerts, Knowledge & Chats)"]

        AuthUI --> VoiceUI
        VoiceUI <--> AudioEngine
        VoiceUI <--> GroundUI
        VoiceUI <--> OpsUI
    end

    subgraph Backend["Application Server"]
        Gateway["API & Authentication Gateway\n(Session Auth & Role-Based Access Control)"]
        VoiceBroker["Real-Time Voice Session Broker\n(Audio Streaming, Interruption & Read-Back Guardrails)"]
        RAG["Hybrid Knowledge Engine\n(Cross-Language Semantic + Keyword Retrieval\n& Shift Note Capture)"]
        OpsOrch["Warehouse & Dispatch Orchestrator\n(Transactional QC Updates, Batch Quarantine,\nDelivery Exceptions, Ticketing & Alerts)"]
        Telemetry["Telemetry & Audit Engine\n(Latency, Actions & Time-Saved Metrics)"]

        Gateway --> VoiceBroker
        Gateway --> OpsOrch
        Gateway --> RAG
        Gateway --> Telemetry
        VoiceBroker <--> RAG
        VoiceBroker <--> OpsOrch
        VoiceBroker --> Telemetry
        OpsOrch --> Telemetry
    end

    subgraph Data["Persistence Layer (PostgreSQL + Vector Store)"]
        AuthStore["Identity, Sessions & Conversation History"]
        WmsStore["Warehouse Orders, Batches, QC Logs\n& Last-Mile Deliveries"]
        CommsStore["Escalation Tickets, Team Alerts & Audit Logs"]
        KnowledgeStore["Enterprise Knowledge Base\n(SOPs, Alerts, Ticket History & Shift Notes\nwith Vector + Full-Text Indexes)"]
    end

    subgraph External["External AI & Cloud Services"]
        LiveAI["Multimodal Live Voice & Reasoning AI\n(Google AI Studio or Vertex AI)"]
        EmbedAI["Text Embedding Service\n(768-d Semantic Vectors)"]
        Jira["Enterprise Issue Tracker\n(Optional Live Sync)"]
        Slack["Team Messaging Channel\n(Optional Live Webhook)"]
    end

    User <-- "Hands-Free Voice / UI" --> Client
    Client <-- "Authenticated REST API" --> Gateway
    Client <-- "Bidirectional Real-Time WebSocket" --> VoiceBroker

    VoiceBroker <-- "Live Audio Stream & Decision Orchestration" --> LiveAI
    RAG --> EmbedAI

    Gateway <--> AuthStore
    VoiceBroker <--> AuthStore
    RAG <--> KnowledgeStore
    OpsOrch <--> WmsStore
    OpsOrch <--> CommsStore
    Telemetry <--> CommsStore

    OpsOrch -. "Optional Cloud Mirror" .-> Jira
    OpsOrch -. "Optional Cloud Mirror" .-> Slack
```

### Key Architectural Flows
- **Voice & Barge-In Loop:** Captures `16 kHz` mono PCM16 microphone audio (optionally mixed with synthesized warehouse conveyor noise), streams over `/ws/live` to Gemini Live, and plays back `24 kHz` PCM16 audio with immediate playback buffer flush on mid-sentence interruptions.
- **Cross-Language Hybrid RAG:** Translates non-English/code-mixed speech into canonical English search queries and ranks knowledge chunks using `72%` cosine similarity (`pgvector` 768-d HNSW) + `28%` PostgreSQL `tsvector` full-text search, with automatic keyword fallback.
- **Read-Back Guardrails:** Read-only lookups execute immediately, while state-mutating operations (WMS QC status updates, batch quarantines, Jira tickets, Slack alerts) require spoken confirmation before committing to PostgreSQL.

---

## 3. Data Model

The persistence layer runs on **PostgreSQL 18 + `pgvector`** (see [schema.sql](file:///Users/mrudula/Projects/Hack2skill-build-with-gemini/backend/src/db/schema.sql)).

- **Solid lines (`--`)**: enforced SQL `FOREIGN KEY` constraints.
- **Dashed lines (`..`)**: logical application-level links used across services.

```mermaid
erDiagram
    users {
        SERIAL id PK
        TEXT username UK
        TEXT display_name
        TEXT role "admin | operator"
        TEXT password_hash
        TEXT hub_location
        TIMESTAMPTZ created_at
    }

    auth_sessions {
        TEXT token PK
        INTEGER user_id FK
        TIMESTAMPTZ created_at
        TIMESTAMPTZ expires_at
        TIMESTAMPTZ revoked_at
    }

    conversation_sessions {
        TEXT id PK
        TEXT auth_session_token FK
        INTEGER user_id FK
        TEXT title
        TIMESTAMPTZ started_at
        TIMESTAMPTZ ended_at
    }

    conversation_messages {
        SERIAL id PK
        TEXT conversation_id FK
        TEXT role "user | agent | system | tool"
        TEXT content
        JSONB metadata
        TIMESTAMPTZ created_at
    }

    audit_logs {
        SERIAL id PK
        TEXT session_id "logical ref to conversation_sessions.id"
        TEXT event_type
        TEXT summary
        INTEGER latency_ms
        TEXT language_mix
        JSONB metadata
        TIMESTAMPTZ created_at
    }

    inventory_batches {
        TEXT batch_code PK
        TEXT sku
        TEXT product_name
        TEXT seller_id
        TEXT hub_location
        INTEGER total_units
        INTEGER available_units
        INTEGER quarantined_units
        NUMERIC_5_2 defect_rate_pct
        TEXT status
        TIMESTAMPTZ updated_at
    }

    orders {
        TEXT order_id PK
        TEXT customer_name
        TEXT sku
        TEXT product_name
        TEXT category
        TEXT seller_id
        TEXT seller_name
        INTEGER order_value_inr
        DATE delivery_date
        TEXT return_reason
        TEXT return_status
        TEXT serial_expected
        TEXT batch_code "logical ref to inventory_batches"
        TEXT bin_location
        TEXT qc_notes
        TIMESTAMPTZ updated_at
    }

    qc_logs {
        SERIAL id PK
        TEXT order_id FK
        TEXT sku
        TEXT decision
        TEXT reason
        TEXT inspector_note
        TEXT language_detected
        BOOLEAN confirmed_by_voice
        TIMESTAMPTZ created_at
    }

    jira_tickets {
        SERIAL id PK
        TEXT ticket_key UK
        TEXT summary
        TEXT description
        TEXT priority
        TEXT category
        TEXT status
        TEXT order_id "optional logical ref to orders"
        TEXT seller_id
        JSONB cited_sources
        TEXT external_url
        TIMESTAMPTZ created_at
    }

    slack_messages {
        SERIAL id PK
        TEXT channel
        TEXT sender
        TEXT role
        TEXT message
        TEXT severity
        TEXT order_id "optional logical ref to orders"
        BOOLEAN external_synced
        TIMESTAMPTZ created_at
    }

    knowledge_chunks {
        SERIAL id PK
        TEXT doc_id UK
        TEXT title
        TEXT source_type
        TEXT source_ref
        TEXT category
        TEXT content
        JSONB metadata
        VECTOR_768 embedding "HNSW cosine index"
        TSVECTOR search_tsv "GIN generated FTS index"
        TIMESTAMPTZ created_at
    }

    last_mile_deliveries {
        TEXT tracking_id PK
        TEXT order_id
        TEXT rider_name
        TEXT route_zone
        TEXT customer_name
        TEXT product_name
        TEXT category
        TEXT payment_mode
        INTEGER amount_inr
        TEXT exception_type
        TEXT delivery_status
        TEXT open_box_otp
        TEXT upi_payment_link
        TEXT rider_notes
        TIMESTAMPTZ updated_at
    }

    users ||--o{ auth_sessions : "owns (ON DELETE CASCADE)"
    users ||--o{ conversation_sessions : "participates in (ON DELETE CASCADE)"
    auth_sessions ||--o{ conversation_sessions : "scopes (ON DELETE CASCADE)"
    conversation_sessions ||--o{ conversation_messages : "contains (ON DELETE CASCADE)"
    conversation_sessions ||..o{ audit_logs : "emits events (session_id)"

    orders ||--o{ qc_logs : "audited by"
    inventory_batches ||..o{ orders : "groups (batch_code)"
    orders ||..o{ jira_tickets : "escalated via (order_id)"
    orders ||..o{ slack_messages : "alerted via (order_id)"
```

---

## 4. API Design & Swagger Testing

### Authentication & RBAC
- Cookie-based authentication using HTTP-only cookie `opsvoice_session` (`SameSite=Lax`, 12-hour TTL, salted `scrypt` password hashes).
- **`admin` (`amit` / `amit123`):** Full operational dashboard + all current and historical operator conversations (`?operator=` filter supported).
- **`operator` (`jay` / `jay123`, `rohan` / `rohan123`):** Full operational dashboard + conversations strictly scoped to the user's own **current login session** (`403 Forbidden` on unauthorized conversation access).

### REST Endpoints (`/api`)

| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/docs` | Public | Interactive **Swagger UI** for testing all REST APIs |
| `GET /api/openapi.json` | Public | Raw OpenAPI 3.0.3 JSON specification |
| `GET /api/health` | Public | AI provider, live model, credential status & integration modes |
| `POST /api/auth/login` | Public | Sign in and set `opsvoice_session` HTTP-only cookie |
| `POST /api/auth/logout` | Cookie | Revoke active session, end open chats & clear cookie |
| `GET /api/auth/me` | Cookie | Return authenticated user profile (`401` if unauthenticated) |
| `GET /api/dashboard` | Required | Return WMS snapshot, last-mile deliveries, Jira tickets, Slack alerts, knowledge & telemetry |
| `GET /api/conversations` | Required | List RBAC-scoped conversation sessions (`?operator=` for admins) |
| `GET /api/conversations/:id/messages` | Required | Get ordered messages for a conversation (`403`/`404` enforced) |
| `POST /api/knowledge/search` | Required | Hybrid semantic + full-text knowledge search |
| `POST /api/knowledge/notes` | Required | Capture & vector-embed a `SHIFT_NOTE` |
| `POST /api/demo/reset` | Required | Reset warehouse orders, batches, knowledge & users to baseline |

### WebSocket Protocol (`/ws/live`)
- Authenticated via `opsvoice_session` cookie on upgrade (`1008` close on missing/invalid auth).
- **Client → Server:** `audio` (base64 16 kHz PCM16), `audio_end`, `text`, `ping`.
- **Server → Client:** `session_ready`, `audio` (24 kHz PCM16), `transcript`, `interrupted`, `turn_complete`, `latency`, `tool_call`, `tool_result`, `systems_updated`, `error`, `session_closed`, `pong`.

### Swagger UI & Sample Payloads
- Start the backend (`npm run dev:backend` or `npm run dev`) and open:
  - **`http://localhost:4000/api/docs`** (direct backend) or **`http://localhost:5173/api/docs`** (via Vite proxy).
- Copy-pasteable sample requests for every endpoint (including admin vs. operator RBAC tests) are documented in **[samplePayloads.md](file:///Users/mrudula/Projects/Hack2skill-build-with-gemini/samplePayloads.md)**.
- Full functional & technical requirements are documented in **[requirement.md](file:///Users/mrudula/Projects/Hack2skill-build-with-gemini/requirement.md)**.

---

## 5. Quick Start

### Prerequisites
- Node.js 22+
- Docker / OrbStack running
- Google AI Studio API Key (`GEMINI_API_KEY`) — or GCP Vertex AI project (`USE_VERTEXAI=true`)

### Setup
1. Start PostgreSQL with `pgvector` (runs on port `5433` so it never collides with existing local Postgres containers):
   ```bash
   npm run db:up
   ```
2. Configure `.env` (copy from `.env.example` and add your `GEMINI_API_KEY`):
   ```bash
   cp -n .env.example .env
   ```
   Edit `.env` and set `GEMINI_API_KEY=...` (or set `USE_VERTEXAI=true`, `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION=us-central1`).
3. Install dependencies and seed enterprise knowledge & warehouse state:
   ```bash
   npm install && npm --prefix backend install && npm --prefix frontend install
   npm run db:seed
   ```
4. Launch both Backend (`:4000`) and Frontend (`:5173`):
   ```bash
   npm run dev
   ```
5. Open:
   - **App UI:** `http://localhost:5173` (sign in with `amit`/`amit123`, `jay`/`jay123`, or `rohan`/`rohan123`, click **Start Live Voice**, and allow microphone access).
   - **Swagger API Tester:** `http://localhost:4000/api/docs` (or `http://localhost:5173/api/docs`).

---

## 6. Demo Script

### Act 1 — Tri-Lingual Mixing + Cross-Language RAG + Mid-Sentence Interruption (`#88412`)
1. Slide **Warehouse Ambient Noise Test** to ~35% to simulate conveyor/floor noise.
2. Speak in mixed **Hindi + Marathi + English**:
   > *"Arre bhai, haa order 88412 cha Sony earbuds box seal tutlela aahe, pan product theek lag raha hai—refund approve karoon ka hold?"*
3. Watch OpsVoice query WMS + `pgvector`, cite `SOP-RET-04 §3.2` and Rohan's `#returns-fraud-alerts` Slack warning on `BATCH-PM-09`, and begin replying in Hinglish/Marathi.
4. **Interrupt mid-sentence:**
   > *"Ruko, box aani inner earbud serial number match nahi hot aahe!"*
5. OpsVoice stops talking immediately (barge-in flush), pivots to `SOP-FRD-02 §1.4`, recommends `HOLD_FRAUD_REVIEW` + `QUARANTINE-BAY-Q9` + `P1 VENDOR_FRAUD` Jira ticket, and asks for spoken confirmation.
6. Say *"Haan, kar do"* → Watch **WMS Orders**, **Jira Queue**, and **Slack Ops** update live!

### Act 2 — Marathi Cold-Chain Batch Quarantine (`#88419`)
Ask in Marathi:
> *"Order 88419 cha Amul dairy pack leak hot aahe aani vaas yetoy—refund deu ka aani batch quarantine karaycha ka?"*
OpsVoice checks `BATCH-SY-14` (`5.2%` defect rate >= `4.0%` threshold in `SOP-COLD-07 §2.1`), recommends customer refund + full batch `QUARANTINE_HOLD`, confirms, and executes.

### Act 3 — Bonus Tribal Knowledge Capture
Say:
> *"Ek shift note save kar: Rack A2 pe PixelMart ke Sony boxes ka tape glue weak aa raha hai."*
OpsVoice saves and embeds the note into `pgvector` live—making it immediately retrievable across English, Hindi, or Marathi.

---

## 7. Productionizing Integrations
Currently `TicketService`, `SlackService`, and `WmsService` operate against PostgreSQL interface tables (`jira_tickets`, `slack_messages`, `orders`, `inventory_batches`). To mirror to live cloud tools, add `SLACK_WEBHOOK_URL` or `JIRA_BASE_URL` / `JIRA_EMAIL` / `JIRA_API_TOKEN` in `.env`—no changes needed to Gemini tools or prompts.
