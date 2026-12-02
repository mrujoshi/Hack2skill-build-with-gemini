# OpsVoice Copilot — Product & Technical Requirements (`requirement.md`)

This document specifies all features, behaviors, data models, APIs, security controls, and user interface capabilities currently implemented in **OpsVoice Copilot**, a real-time, tri-lingual voice-to-voice Knowledge & Decision Agent for e-commerce warehouse and dark-store Returns Quality-Check (QC) operations.

---

## 1. Product Overview & Operational Scope

- **Target Environment:** E-commerce fulfillment hub & dark-store inspection bays (`Pune-West-FC-02`).
- **Target Personas:**
  - **Returns QC Operators (`operator`):** Associates standing at noisy inspection bays handling physical packages hands-free.
  - **Hub Admins / Shift Leads (`admin`):** Supervisors overseeing floor operations, escalations, and cross-shift operator conversation audits.
- **Core Problem Solved:** Eliminates the ~4.5-minute context-switching overhead of manually cross-referencing English SOP documents, Slack fraud alerts, historical Jira tickets, and WMS/OMS tables while holding physical returns.
- **Operational Value Metrics (Tracked in Telemetry):**
  - Estimated time saved per interaction: `1.8 min` per voice turn + `3.5 min` per executed system action.
  - Estimated query cost benchmark: `₹0.42` per query.

---

## 2. System Architecture & Technology Stack

| Layer | Implemented Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite (`:5173`), Tailwind CSS v4, Lucide React | 3-column Command Center UI, AudioWorklet PCM capture/playback, ARIA-compliant controls |
| **Backend** | Node.js 22+, Express, TypeScript (`tsx`), WebSocket (`ws` at `/ws/live`) | REST APIs, cookie-based auth, Gemini Live bidirectional proxy, tool orchestration |
| **AI & Embeddings** | `@google/genai` SDK (`gemini-3.1-flash-live-preview`, `gemini-embedding-001`) | Native audio-to-audio streaming, barge-in, function calling, 768-d embeddings |
| **AI Providers** | Google AI Studio (`GEMINI_API_KEY`) or GCP Vertex AI (`USE_VERTEXAI=true`) | Config-driven switching in `backend/src/config.ts` without code changes |
| **Database** | PostgreSQL 18 + `pgvector` (`0.8.7-pg18-trixie`, Docker Compose port `5433`) | Operational WMS/Jira/Slack state, auth/conversations, HNSW vector + GIN FTS search |

---

## 3. Authentication & Role-Based Access Control (RBAC)

### 3.1 Session Authentication
- **Password Storage:** Salted `scrypt` hashing (`16`-byte random salt, `64`-byte derived key) verified with constant-time comparison (`crypto.timingSafeEqual`).
- **Session Tokens:** `32`-byte random hex tokens stored in `auth_sessions` with a `12`-hour TTL and explicit `revoked_at` support on logout.
- **Cookie Transport:** HTTP-only `opsvoice_session` cookie (`SameSite=Lax`, `Path=/`, `maxAge: 12h`).
- **Enforcement:**
  - All protected REST routes (`/api/dashboard`, `/api/conversations*`, `/api/knowledge/*`, `/api/demo/reset`) use `requireAuth` middleware (`401` if missing/expired/revoked).
  - WebSocket `/ws/live` validates the session cookie on handshake; unauthenticated connections receive `{ type: "error", code: "AUTH_REQUIRED" }` and close with code `1008`.
  - Signing out revokes the auth token and stamps `ended_at` on associated active `conversation_sessions`.

### 3.2 Role Permissions & Conversation Visibility Scoping
- **Seeded Accounts (`Pune-West-FC-02`):**
  - **Admin:** `amit` / `amit123` (Display: `Amit`, Role: `admin`)
  - **Operators:** `jay` / `jay123` (Display: `Jay`, Role: `operator`), `rohan` / `rohan123` (Display: `Rohan`, Role: `operator`)
- **Access Rules:**
  - **Inventory, Jira, Slack, Knowledge, Telemetry, and Live Voice:** Accessible to both `admin` and `operator`.
  - **Conversation History (`GET /api/conversations`, `GET /api/conversations/:id/messages`):**
    - **`admin`:** Can view all current and historical conversation sessions across all operators, with UI filters by operator (`ALL`, `jay`, `rohan`, `amit`) and session scope (`ALL`, `CURRENT`, `HISTORICAL`).
    - **`operator`:** Strictly scoped at both the SQL query and endpoint authorization layers to **only their own conversations from their current active login session**. Attempting to fetch another user's or a prior session's conversation returns `403 Forbidden`.

### 3.3 Login Experience (`LoginScreen`)
- Accessible username/password form (`autoComplete`, `enterKeyHint`, focus management on validation/auth errors, `role="alert"` error banner).
- Password visibility toggle (`Show password` / `Hide password`) with `aria-pressed` state and visually-hidden screen-reader warning.
- Click-to-fill **Demo User Accounts** cards displaying each account's role, visibility scope hint, and credentials.

---

## 4. Real-Time Tri-Lingual Voice Copilot & Audio Pipeline

### 4.1 Bidirectional Gemini Live Session (`liveSessionManager.ts`)
- Connects to Gemini Live (`gemini-3.1-flash-live-preview`) with `Modality.AUDIO`, `inputAudioTranscription`, `outputAudioTranscription`, prebuilt voice `Aoede`, system instructions (`OPSVOICE_SYSTEM_PROMPT`), and 6 declared function tools.
- **Audio Input Buffering & Protocol Safety:** Buffers up to 40 incoming PCM audio chunks prior to `setupComplete` and pauses `sendRealtimeInput` audio streaming while `pendingToolCalls > 0`, flushing buffered chunks once `sendToolResponse` completes to prevent Live API `1008` protocol errors.
- **Text Fallback & Keepalive:** Supports `{ type: "text" }`, `{ type: "audio_end" }` (`audioStreamEnd: true`), and `{ type: "ping" }` / `{ type: "pong" }` over the client WebSocket.

### 4.2 Browser Audio Engine (`PcmAudioEngine` + `pcm-processor.js`)
- **Capture:** Requests mono microphone stream with `echoCancellation`, `noiseSuppression`, and `autoGainControl` enabled; resamples to **16 kHz PCM16** via an `AudioWorkletNode` (`pcm-capture-processor`) emitting `1600`-sample (`~100 ms`) base64 chunks and real-time RMS mic energy levels.
- **Playback:** Decodes **24 kHz PCM16** response audio chunks and schedules gapless `AudioBufferSourceNode` playback.
- **Mid-Sentence Barge-In / Interruption:**
  - On Gemini `serverContent.interrupted`, the backend immediately flushes pending turn transcripts and sends `{ type: "interrupted" }` to the client, which stops all active playback sources (`interruptPlayback()`) and logs a system event.
  - A manual **Interrupt Audio** button in the UI also flushes active playback on demand.
- **Mute Control:** Muting stops microphone chunk emission, zeroes the level meter, and sends `audio_end` to signal end-of-speech to Gemini Live.

### 4.3 Warehouse Ambient Noise Simulator
- Synthesizes realistic warehouse floor noise inside the Web Audio capture graph (filtered pink/brown noise combined with a `110 Hz` periodic conveyor hum).
- Controlled via the **Warehouse Ambient Noise Test** range slider (`0` to `0.45` gain, displayed as `Quiet` to `100%`) so operators/evaluators can test speech recognition resilience under simulated floor noise.

### 4.4 Tri-Lingual & Code-Switched Language Handling
- Understands **English, Hindi, Marathi, Hinglish, and Hindi+Marathi+English code-mixed speech** within single utterances.
- Mirrors the operator's spoken language/register in concise **2–4 sentence** floor-ready responses while retaining standard English operational terms (e.g., `serial mismatch`, `quarantine`, `Jira ticket`).
- Includes 4 one-click **Quick Demo Prompts** in the Voice Copilot panel for rapid text-triggered testing alongside live voice.

---

## 5. Cross-Language Hybrid RAG & Tribal Knowledge Capture

### 5.1 Hybrid Search (`knowledgeService.ts`)
- **Vector + Full-Text Ranking:** Translates non-English / code-mixed operator queries into canonical English search terms (via tool invocation) and scores `knowledge_chunks` using:
  - `72%` cosine similarity on `768`-dimensional `gemini-embedding-001` embeddings (`RETRIEVAL_QUERY` vs `RETRIEVAL_DOCUMENT`, indexed with HNSW `vector_cosine_ops`).
  - `28%` PostgreSQL full-text ranking (`ts_rank_cd` over a stored GIN-indexed `tsvector` combining `title`, `source_ref`, and `content`).
- **Automatic Fallback & Backfill:**
  - Falls back seamlessly to PostgreSQL `ILIKE` + `plainto_tsquery` keyword search if AI credentials/embeddings are unavailable.
  - Automatically backfills `NULL` embeddings (`ensureMissingEmbeddings`) in the background when a live session starts or during search once credentials are present.
- **Source Filtering:** Supports filtering by `ALL`, `SOP_DOC`, `SLACK_THREAD`, `JIRA_HISTORY`, or `SHIFT_NOTE`.

### 5.2 Seeded Enterprise Knowledge Corpus
- **SOPs (`SOP_DOC`):**
  - `SOP-RET-04 §3.2`: Electronics & Audio Wearables Open-Seal Return Inspection SOP (`> ₹3,000`, serial verification, `15%` restocking deduction, `RESTOCK_B_GRADE`).
  - `SOP-FRD-02 §1.4`: Serial Number Mismatch & Return Swap Fraud Escalation Protocol (`HOLD_FRAUD_REVIEW`, `QUARANTINE-BAY-Q9`, `P1 VENDOR_FRAUD` Jira ticket, `#returns-fraud-alerts`, mandatory read-back).
  - `SOP-COLD-07 §2.1`: Cold-Chain & Perishable Leakage / Batch Defect Threshold SOP (`COLD-DISPOSAL-01`, `APPROVED_REFUND_DAMAGED` `< ₹2,000`, `4.0%` batch defect threshold triggering `QUARANTINE_HOLD` + `P1 BATCH_DEFECT` + `#pune-fc-floor`).
  - `SOP-APP-02 §1.1`: Apparel Size Return & Hangtag / Mislabel Inspection SOP (`RESTOCK_GRADE_A` vs `QC-HOLD-TAG`).
  - `SOP-ELEC-09 §4.1`: High-Value Home Appliances DOA Bench Test & RTV SOP (`> ₹5,000`, `QC Bench #3` wattage test, `DEFECTIVE_RTV`, `P2 BATCH_DEFECT`).
- **Slack History (`SLACK_THREAD`):**
  - `SLACK-FRAUD-091`: Rohan Kulkarni's `#returns-fraud-alerts` warning on `SLR-PIXELMART` / `BATCH-PM-09` (resealed boxes with swapped inner earbuds).
  - `SLACK-FLOOR-092`: Sneha Joshi's `#pune-fc-floor` warning on `BATCH-MS-22` (outer Size L bag vs inner Size M collar tag).
- **Historical Jira (`JIRA_HISTORY`):**
  - `JIRA-HIST-1018`: Past `OPS-1018` incident (`₹42,000` shrinkage on `SLR-PIXELMART` open-box audio returns).

### 5.3 Live Tribal Knowledge Capture (`SHIFT_NOTE`)
- Operators can speak floor observations (e.g., *"Ek shift note save kar..."*) or submit via `POST /api/knowledge/notes`.
- `captureShiftNote` stores the observation as a `SHIFT_NOTE` in `knowledge_chunks`, generates a 768-d embedding immediately, records a `KNOWLEDGE_CAPTURED` audit event, and makes the note instantly searchable in any language.

---

## 6. Gemini Live Tool Execution, Safety Guardrails & Integrations

### 6.1 Read-Only Tools (Executed Automatically)
1. **`lookup_order_and_batch(identifier)`:** Looks up live order records by Order ID (e.g., `88412`, stripping optional `#`), SKU, or Batch Code, joined with `inventory_batches` metrics (`defect_rate_pct`, `available_units`, `quarantined_units`, `batch_status`) and recent `qc_logs`. Falls back to direct batch lookup if no order matches.
2. **`search_enterprise_knowledge(english_query, source_type?)`:** Executes hybrid `pgvector` + FTS search and returns up to 4 scored citations, populating the UI's **Retrieved Knowledge Citations** feed.

### 6.2 Mutating Tools (Gated by Mandatory Read-Back Confirmation)
Per `OPSVOICE_SYSTEM_PROMPT`, the agent **must** speak a read-back confirmation stating the exact action, target Order/Batch ID, status/bin, and priority/channel, and receive verbal confirmation before invoking:
1. **`update_order_qc_status(...)`:** Runs an atomic PostgreSQL transaction (`BEGIN`/`COMMIT`/`ROLLBACK`) that:
   - Updates `orders.return_status`, `bin_location`, `qc_notes`, and `updated_at`.
   - Appends an immutable audit entry in `qc_logs` (`confirmed_by_voice = TRUE`, `language_detected`).
   - Adjusts `inventory_batches.quarantined_units` / `available_units` and sets batch status to `QUARANTINE_HOLD` when `quarantine_entire_batch` is `true`.
2. **`create_jira_ticket(...)`:** Creates an `OPEN` ticket with sequential key (`OPS-1040+`), priority (`P0`–`P3`), category (`VENDOR_FRAUD`, `BATCH_DEFECT`, `COLD_CHAIN_BREACH`, `QC_ESCALATION`, `DAMAGED_TRANSIT`), linked `order_id`/`seller_id`, and `cited_sources`.
   - **Production Cloud Mirror:** When `JIRA_BASE_URL`, `JIRA_EMAIL`, and `JIRA_API_TOKEN` are configured, mirrors the issue to Jira Cloud REST API v3 (`/rest/api/3/issue`) and stores `external_url`. Otherwise operates in `postgres_proxy` mode.
3. **`post_slack_alert(...)`:** Normalizes channel name (`#...`), inserts into `slack_messages` (`info`, `warning`, `critical`) as `OpsVoice Agent`.
   - **Production Cloud Mirror:** When `SLACK_WEBHOOK_URL` is set, posts formatted alerts to Slack and records `external_synced = true`.
4. **`save_shift_knowledge_note(...)`:** Persists and vector-embeds operator tribal knowledge into `knowledge_chunks`.

### 6.3 Grounding & Action Traceability
- Every tool invocation emits WebSocket `tool_call` (`running`) and `tool_result` (`done` / `error`, `citations`, `actionSummary`) events to the **GroundingPanel** and logs `TOOL_CALL` / `ACTION_EXECUTED` events to `audit_logs` and `conversation_messages`.
- Any mutating tool emits `{ type: "systems_updated" }`, triggering an immediate dashboard refresh across all enterprise tabs.

---

## 7. Command Center UI, Enterprise Data Views & Demo Baseline

### 7.1 Three-Column Workspace (`App.tsx`)
1. **Header Telemetry (`HeaderTelemetry`):** Displays Hub badge, Live Voice / Standby / API Key Missing status pill, active AI provider & model, real-time / average **Voice Latency (ms)**, **Actions Executed**, **Time Saved (min)**, **Est. Cost / Query (`₹0.42`)**, signed-in user & role badge, **ThemeToggle**, **Reset Demo DB**, and **Sign Out**.
2. **Left Column (`VoiceCopilotPanel`):** Animated mic level orb & progress meter, Start/Mute/Interrupt/End controls, Warehouse Ambient Noise Test slider, live tri-lingual transcript (`aria-live="polite"`), Quick Demo Prompts, and fallback text input.
3. **Center Column (`GroundingPanel`):** Real-time **Retrieved Knowledge Citations** cards (source type badge, reference, hybrid score, excerpt) and **Backend Execution Trace** log.
4. **Right Column (`EnterpriseSystemsPanel`):** ARIA `tablist` with Left/Right arrow keyboard navigation across 5 live tabs:
   - **WMS Orders:** Returns QC Queue table (`#88412`, `#88419`, `#88425`, `#88431`, `#88440`) and Inventory Batches table (`BATCH-PM-09`, `BATCH-PM-11`, `BATCH-SY-14`, `BATCH-MS-22`, `BATCH-AH-05`).
   - **Jira Queue:** Escalation tickets (`OPS-1018`, `OPS-1034`, plus newly created tickets).
   - **Slack Ops:** Channel feed (`#returns-fraud-alerts`, `#pune-fc-floor`, `#shift-handover`, plus newly posted alerts).
   - **Knowledge:** Full corpus browser with native `<dialog closedby="any">` modal inspection showing full content and `pgvector 768-d` indexing status.
   - **All Chats / My Session:** Persisted conversation history with role-based filters (Admin) or current-session scoping (Operator) and a modal transcript viewer showing `user`, `tool`, and `agent` turns.

### 7.2 Demo Reset (`POST /api/demo/reset`)
- Re-runs `seedDatabase()` to restore the 5 baseline orders (`PENDING_QC`), 5 inventory batches, seeded knowledge chunks, user accounts, and baseline historical sessions/tickets/messages if missing.

---

## 8. Accessibility, Theming & UX Standards

- **Light/Dark Theme (`ThemeToggle` + `index.css` + `index.html`):**
  - Follows OS `prefers-color-scheme` by default using `color-scheme: light dark` and CSS `light-dark(...)` tokens.
  - Supports explicit user override persisted in `localStorage` (`color-scheme`), applied pre-paint in `index.html`, synced via `<meta name="color-scheme">` and cross-tab `storage` events, and mapped to Tailwind v4 `@custom-variant dark`.
- **Accessibility:**
  - Skip-to-workspace link (`#main-workspace`).
  - High-contrast `:focus-visible` `3px` outlines.
  - Semantic landmarks (`<header>`, `<main>`, `<aside>`, `<section>`), table `<caption>` and `<th scope="col">`, `aria-live` regions for errors and live transcripts, and native modal `<dialog>` with backdrop blur.

---

## 9. API & WebSocket Contract Summary

### 9.1 REST Endpoints (`/api`)
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Returns AI provider, Live model, credential status, and Jira/Slack adapter mode |
| `POST /api/auth/login` | Public | Authenticates username/password, sets `opsvoice_session` cookie |
| `POST /api/auth/logout` | Cookie | Revokes active auth session, closes active conversation sessions, clears cookie |
| `GET /api/auth/me` | Cookie | Returns authenticated user profile (`401` if unauthenticated) |
| `GET /api/dashboard` | Required | Returns aggregated WMS snapshot, Jira tickets, Slack messages, knowledge chunks, and telemetry |
| `GET /api/conversations` | Required | Lists conversations scoped by RBAC (`?operator=` supported for `admin`) |
| `GET /api/conversations/:id/messages` | Required | Returns session metadata & ordered transcript messages (`403` if operator lacks access) |
| `POST /api/knowledge/search` | Required | Runs hybrid semantic + full-text search (`query`, optional `sourceType`) |
| `POST /api/knowledge/notes` | Required | Captures and embeds a new `SHIFT_NOTE` (`title`, `observation`, `category`, `author?`) |
| `POST /api/demo/reset` | Required | Resets baseline warehouse orders, batches, knowledge, and users |

### 9.2 WebSocket Protocol (`/ws/live`)
- **Client → Server:** `audio` (base64 16 kHz PCM16), `audio_end`, `text`, `ping`.
- **Server → Client:** `session_ready`, `audio` (24 kHz PCM16), `transcript` (`user` | `agent`), `interrupted`, `turn_complete`, `latency`, `tool_call`, `tool_result`, `systems_updated`, `error`, `session_closed`, `pong`.

---

## 10. Database Schema & Configuration

### 10.1 PostgreSQL Tables (`backend/src/db/schema.sql`)
- `orders`, `inventory_batches`, `qc_logs` (WMS/OMS state & QC audit trail)
- `jira_tickets`, `slack_messages` (Escalation & floor comms proxy/mirror tables)
- `knowledge_chunks` (`vector(768)` + generated `search_tsv` with HNSW & GIN indexes)
- `audit_logs` (Latency & operational telemetry)
- `users`, `auth_sessions`, `conversation_sessions`, `conversation_messages` (Auth, RBAC, and persisted transcripts)

### 10.2 Environment Variables (`.env.example`)
- **AI:** `USE_VERTEXAI`, `GEMINI_API_KEY`, `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION`, `GEMINI_LIVE_MODEL`, `GEMINI_EMBEDDING_MODEL`
- **Database & Server:** `DATABASE_URL`, `PORT`, `CORS_ORIGIN`
- **Optional Cloud Mirrors:** `SLACK_WEBHOOK_URL`, `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, `JIRA_PROJECT_KEY`
