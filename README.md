# OpsVoice Copilot — Tri-Lingual Voice-to-Voice Knowledge & Decision Agent for E-Commerce

Real-time hands-free **Returns Quality-Check (QC) & Dark-Store Inventory Copilot** built for the **Hack2Skill — Build with Google Gemini** hackathon using the **Gemini Live API** (`gemini-3.1-flash-live-preview`), **Node.js/TypeScript**, **React + Vite**, and **PostgreSQL + `pgvector`**.

---

## 1. Problem & Submission Framing

- **Target User & Setting:** Returns QC associates & floor leads at an e-commerce fulfillment hub (`Pune-West-FC-02`) standing at noisy inspection bays with boxes in hand.
- **Operational Friction:** Associates encounter damaged, opened, or suspect returns and have to stop inspecting to piece together **English SOPs**, **Slack fraud alerts**, **historical Jira tickets**, and **WMS/OMS records** across multiple tools before updating inventory or filing escalations.
- **Action Execution Path:**
  1. Associate speaks naturally in **English, Hindi, Marathi, Hinglish, or Hindi+Marathi+English code-mixed speech**.
  2. **Gemini Live API** processes native audio directly (supporting mid-sentence interruptions/barge-in), extracts canonical English operational search terms, and calls `lookup_order_and_batch` + `search_enterprise_knowledge` (`pgvector` + PostgreSQL full-text hybrid search).
  3. Agent synthesizes findings across SOPs, Slack threads, and Jira history, cites exact sources, speaks a **mandatory read-back confirmation**, and—upon verbal approval—executes real PostgreSQL transactions (`update_order_qc_status`, `create_jira_ticket`, `post_slack_alert`, or `save_shift_knowledge_note`).
- **Commercial Viability & Unit Economics:**
  - Reduces multi-system exception resolution from ~4.5 minutes to < 30 seconds hands-free.
  - Prevents high-value swap-fraud shrinkage (e.g., catching ₹7,990 earbuds serial mismatches before auto-refund).
  - Estimated query cost: ~₹0.42/query vs. ₹35+ in manual supervisor escalation & shrinkage risk.

---

## 2. Quick Start

### Prerequisites
- Node.js 22+
- Docker / OrbStack running
- Google AI Studio API Key (`GEMINI_API_KEY`) — or GCP Vertex AI project (`USE_VERTEXAI=true`)

### Setup
1. Start PostgreSQL with `pgvector` (runs on port `5433` so it never collides with existing local Postgres containers):
   ```bash
   npm run db:up
   ```
2. Configure `.env` (already copied from `.env.example`—add your `GEMINI_API_KEY`):
   ```bash
   cp -n .env.example .env
   ```
   Edit `.env` and set `GEMINI_API_KEY=...` (or set `USE_VERTEXAI=true`, `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION=us-central1`).
3. Seed (or re-embed) enterprise knowledge & warehouse state:
   ```bash
   npm run db:seed
   ```
4. Launch both Backend (`:4000`) and Frontend (`:5173`):
   ```bash
   npm run dev
   ```
5. Open `http://localhost:5173` in Chrome/Edge/Safari, click **Start Live Voice**, and allow microphone access.

---

## 3. Demo Script (Hits Every Hackathon Rubric Criterion)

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

## 4. Productionizing Integrations
Currently `TicketService`, `SlackService`, and `WmsService` operate against PostgreSQL interface tables (`jira_tickets`, `slack_messages`, `orders`, `inventory_batches`). To mirror to live cloud tools, simply add `SLACK_WEBHOOK_URL` or `JIRA_BASE_URL` / `JIRA_EMAIL` / `JIRA_API_TOKEN` in `.env`—no changes needed to Gemini tools or prompts.
