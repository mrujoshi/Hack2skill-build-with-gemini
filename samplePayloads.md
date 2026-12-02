# OpsVoice Copilot — Swagger Sample Payloads (`samplePayloads.md`)

Use these sample payloads to test every REST endpoint directly inside **Swagger UI**:
- **Swagger UI (Backend):** `http://localhost:4000/api/docs`
- **Swagger UI (Via Vite Proxy):** `http://localhost:5173/api/docs`
- **OpenAPI JSON Spec:** `http://localhost:4000/api/openapi.json`

> **Cookie Auth Tip for Swagger UI:**
> Protected endpoints rely on the HTTP-only `opsvoice_session` cookie. Run **`POST /auth/login`** first inside Swagger UI—your browser automatically stores the cookie and sends it on all subsequent **Try it out** calls on the same origin.

---

## 1. Health Check

### `GET /health` (Public)
- **Parameters:** None
- **Expected Response (`200 OK`):**
```json
{
  "ok": true,
  "provider": "Google AI Studio",
  "model": "gemini-3.1-flash-live-preview",
  "aiConfigured": true,
  "integrations": {
    "wms": "postgres_proxy",
    "jira": "postgres_proxy",
    "slack": "postgres_proxy"
  }
}
```

---

## 2. Authentication & Session Management

### `POST /auth/login` (Public)

#### Payload A — Admin Login (`Amit`)
Use this to test full system access + cross-operator historical conversation audit (`GET /conversations`).
```json
{
  "username": "amit",
  "password": "amit123"
}
```

#### Payload B — Operator Login (`Jay`)
Use this to test RBAC scoping (`operator` only sees own conversations from current login session).
```json
{
  "username": "jay",
  "password": "jay123"
}
```

#### Payload C — Operator Login (`Rohan`)
```json
{
  "username": "rohan",
  "password": "rohan123"
}
```

#### Payload D — Negative Test: Missing Password (`400 Bad Request`)
```json
{
  "username": "jay",
  "password": ""
}
```

#### Payload E — Negative Test: Invalid Credentials (`401 Unauthorized`)
```json
{
  "username": "jay",
  "password": "wrong_password"
}
```

---

### `GET /auth/me` (Cookie Check)
- **Parameters:** None (uses `opsvoice_session` cookie)
- **Expected Response (`200 OK` when logged in, `401` with `{ "user": null }` when signed out):**
```json
{
  "user": {
    "id": 1,
    "username": "amit",
    "displayName": "Amit",
    "role": "admin",
    "hubLocation": "Pune-West-FC-02"
  }
}
```

---

### `POST /auth/logout` (Cookie Check)
- **Parameters:** None
- **Behavior:** Revokes the active `auth_sessions` token, ends any open `conversation_sessions`, and clears `opsvoice_session`.
- **Expected Response (`200 OK`):**
```json
{
  "ok": true
}
```

---

## 3. Enterprise Dashboard

### `GET /dashboard` (Auth Required)
- **Parameters:** None
- **Expected Response (`200 OK`):** Returns `wms` (`orders`, `batches`, `qcLogs`), `deliveries` (`last_mile_deliveries`), `tickets`, `slack`, `knowledge`, and `telemetry`.

---

## 4. Conversations & RBAC Scoping

### `GET /conversations` (Auth Required)

#### Test Case A — All Visible Conversations
- **Query Parameter `operator`:** *(leave blank)*
- **Expected Behavior:**
  - If signed in as **Admin (`amit`)**: returns all current and historical sessions across `jay`, `rohan`, and `amit` (including seeded `hist-jay-88412` and `hist-rohan-88419`).
  - If signed in as **Operator (`jay` or `rohan`)**: returns only conversations created in the current login session.

#### Test Case B — Admin Filter by Operator (`jay`)
- **Query Parameter `operator`:**
```text
jay
```

#### Test Case C — Admin Filter All Users (`ALL`)
- **Query Parameter `operator`:**
```text
ALL
```

---

### `GET /conversations/{id}/messages` (Auth Required)

#### Test Case A — Inspect Seeded Sony Earbuds Session (Admin Only)
- **Path Parameter `id`:**
```text
hist-jay-88412
```
- **Expected Behavior:**
  - Signed in as **Admin (`amit`)**: `200 OK` with `session` metadata and `messages` array.
  - Signed in as **Operator (`jay` or `rohan`)**: `403 Forbidden` (`"Access denied: operators can only view their own current-session conversations."`).

#### Test Case B — Inspect Seeded Cold-Chain Session (Admin Only)
- **Path Parameter `id`:**
```text
hist-rohan-88419
```

#### Test Case C — Negative Test: Non-Existent Session (`404 Not Found`)
- **Path Parameter `id`:**
```text
does-not-exist-999
```

---

## 5. Knowledge Hybrid Search & Shift Note Capture

### `POST /knowledge/search` (Auth Required)

#### Payload A — Electronics / Earbuds Fraud SOP + Slack (`ALL`)
```json
{
  "query": "broken box seal earbuds serial number mismatch fraud SOP",
  "sourceType": "ALL"
}
```

#### Payload B — Cold-Chain Dairy Leakage Threshold (`SOP_DOC` filter)
```json
{
  "query": "leaking dairy cold chain batch defect rate quarantine",
  "sourceType": "SOP_DOC"
}
```

#### Payload C — Slack Floor Alerts (`SLACK_THREAD` filter)
```json
{
  "query": "PixelMart resealed adhesive swapped earbuds",
  "sourceType": "SLACK_THREAD"
}
```

#### Payload D — Historical Shrinkage Tickets (`JIRA_HISTORY` filter)
```json
{
  "query": "PixelMart open-box audio shrinkage loss",
  "sourceType": "JIRA_HISTORY"
}
```

#### Payload E — Captured Floor Shift Notes (`SHIFT_NOTE` filter)
```json
{
  "query": "Rack A2 weak tape glue PixelMart Sony",
  "sourceType": "SHIFT_NOTE"
}
```

---

### `POST /knowledge/notes` (Auth Required)

#### Payload A — Electronics Bay Observation (`201 Created`)
```json
{
  "title": "Weak tape adhesive on PixelMart Sony boxes",
  "observation": "Rack A2 PixelMart Sony WF-C700N boxes have weak outer tape glue; always check inner charging case serial before refund.",
  "category": "electronics_audio",
  "author": "Jay (QC Bay A2)"
}
```

#### Payload B — Cold-Chain Bay Observation (`201 Created`)
```json
{
  "title": "Cold Bay C1 door seal condensation",
  "observation": "Inspect outer carton moisture on Batch BATCH-SY-14 dairy returns at Cold Bay C1 before logging transit leakage.",
  "category": "fmcg_perishable",
  "author": "Rohan (Cold Bay C1)"
}
```

#### Payload C — Minimal Payload (`category` & `author` default automatically)
```json
{
  "title": "Apparel hangtag barcode check",
  "observation": "Check inner collar tag size on all Nike Dri-FIT BATCH-MS-22 returns before routing to Grade A."
}
```

#### Payload D — Negative Test: Missing Required Fields (`400 Bad Request`)
```json
{
  "title": "Incomplete note"
}
```

---

## 6. Demo Baseline Reset

### `POST /demo/reset` (Auth Required)
- **Request Body:** None
- **Expected Response (`200 OK`):**
```json
{
  "ok": true,
  "message": "Demo warehouse state reset to initial baseline."
}
```

---

## 7. WebSocket `/ws/live` Reference Payloads (Non-Swagger)

Swagger UI tests REST endpoints only. For WebSocket clients (`ws://localhost:4000/ws/live` with the `opsvoice_session` cookie), sample client frames are:

```json
{ "type": "ping" }
```
```json
{
  "type": "text",
  "text": "Arre bhai, haa order 88412 cha Sony earbuds box seal tutlela aahe, pan product theek lag raha hai—refund approve karoon ka hold?"
}
```
```json
{ "type": "audio_end" }
```
