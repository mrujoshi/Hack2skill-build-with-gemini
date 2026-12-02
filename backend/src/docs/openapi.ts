export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "OpsVoice Copilot API",
    version: "1.0.0",
    description:
      "REST API for OpsVoice Copilot — Tri-Lingual Voice-to-Voice Returns QC & Dark-Store Inventory Copilot (`Pune-West-FC-02`).\n\n" +
      "**How to test authenticated endpoints in Swagger UI:**\n" +
      "1. Run `POST /auth/login` with a demo account (e.g. `amit` / `amit123` for Admin, or `jay` / `jay123` for Operator).\n" +
      "2. The browser automatically stores the `opsvoice_session` HTTP-only cookie for subsequent requests.\n" +
      "3. See `samplePayloads.md` in the repository root for copy-pasteable payloads and RBAC test scenarios.",
  },
  servers: [
    {
      url: "/api",
      description: "Same-origin API base (works on :5173 Vite proxy and :4000 backend)",
    },
  ],
  tags: [
    { name: "Health", description: "Provider & integration readiness checks" },
    { name: "Auth", description: "Cookie-based session authentication & RBAC identity" },
    { name: "Dashboard", description: "Aggregated WMS, Jira, Slack, Knowledge & Telemetry snapshot" },
    { name: "Conversations", description: "RBAC-scoped live & historical voice session transcripts" },
    { name: "Knowledge", description: "Hybrid pgvector + full-text RAG search and shift note capture" },
    { name: "Demo", description: "Baseline warehouse state reset utilities" },
  ],
  components: {
    securitySchemes: {
      cookieAuth: {
        type: "apiKey",
        in: "cookie",
        name: "opsvoice_session",
        description: "HTTP-only session cookie set automatically by POST /auth/login",
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        properties: {
          error: { type: "string", example: "Authentication required" },
        },
        required: ["error"],
      },
      AuthUser: {
        type: "object",
        properties: {
          id: { type: "integer", example: 1 },
          username: { type: "string", example: "amit" },
          displayName: { type: "string", example: "Amit" },
          role: { type: "string", enum: ["admin", "operator"], example: "admin" },
          hubLocation: { type: "string", example: "Pune-West-FC-02" },
        },
      },
      LoginRequest: {
        type: "object",
        required: ["username", "password"],
        properties: {
          username: { type: "string", example: "amit" },
          password: { type: "string", example: "amit123" },
        },
      },
      KnowledgeSearchRequest: {
        type: "object",
        required: ["query"],
        properties: {
          query: {
            type: "string",
            example: "broken box seal earbuds serial number mismatch fraud SOP",
          },
          sourceType: {
            type: "string",
            enum: ["ALL", "SOP_DOC", "SLACK_THREAD", "JIRA_HISTORY", "SHIFT_NOTE"],
            example: "ALL",
          },
        },
      },
      ShiftNoteRequest: {
        type: "object",
        required: ["title", "observation"],
        properties: {
          title: {
            type: "string",
            example: "Weak tape adhesive on PixelMart Sony boxes",
          },
          observation: {
            type: "string",
            example:
              "Rack A2 PixelMart Sony WF-C700N boxes have weak outer tape glue; always check inner charging case serial before refund.",
          },
          category: {
            type: "string",
            default: "warehouse_ops",
            example: "electronics_audio",
          },
          author: {
            type: "string",
            example: "Jay (QC Bay A2)",
          },
        },
      },
    },
  },
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Check backend health, AI provider, and integration modes",
        responses: {
          "200": {
            description: "Backend health status",
            content: {
              "application/json": {
                example: {
                  ok: true,
                  provider: "Google AI Studio",
                  model: "gemini-3.1-flash-live-preview",
                  aiConfigured: true,
                  integrations: {
                    wms: "postgres_proxy",
                    jira: "postgres_proxy",
                    slack: "postgres_proxy",
                  },
                },
              },
            },
          },
        },
      },
    },
    "/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Sign in with username and password (sets opsvoice_session cookie)",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/LoginRequest" },
              examples: {
                adminAmit: {
                  summary: "Admin (Amit — full conversation audit access)",
                  value: { username: "amit", password: "amit123" },
                },
                operatorJay: {
                  summary: "Operator (Jay — current-session chat scope)",
                  value: { username: "jay", password: "jay123" },
                },
                operatorRohan: {
                  summary: "Operator (Rohan — current-session chat scope)",
                  value: { username: "rohan", password: "rohan123" },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Authenticated user profile; sets HTTP-only opsvoice_session cookie",
            content: {
              "application/json": {
                example: {
                  user: {
                    id: 1,
                    username: "amit",
                    displayName: "Amit",
                    role: "admin",
                    hubLocation: "Pune-West-FC-02",
                  },
                },
              },
            },
          },
          "400": {
            description: "Missing username or password",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
                example: { error: "Username and password are required." },
              },
            },
          },
          "401": {
            description: "Invalid credentials",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
                example: { error: "Invalid username or password." },
              },
            },
          },
        },
      },
    },
    "/auth/logout": {
      post: {
        tags: ["Auth"],
        summary: "Revoke active session token and clear cookie",
        responses: {
          "200": {
            description: "Logged out",
            content: {
              "application/json": {
                example: { ok: true },
              },
            },
          },
        },
      },
    },
    "/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Get currently authenticated user from session cookie",
        security: [{ cookieAuth: [] }],
        responses: {
          "200": {
            description: "Authenticated user",
            content: {
              "application/json": {
                example: {
                  user: {
                    id: 1,
                    username: "amit",
                    displayName: "Amit",
                    role: "admin",
                    hubLocation: "Pune-West-FC-02",
                  },
                },
              },
            },
          },
          "401": {
            description: "Not authenticated",
            content: {
              "application/json": {
                example: { user: null },
              },
            },
          },
        },
      },
    },
    "/dashboard": {
      get: {
        tags: ["Dashboard"],
        summary: "Fetch live WMS orders, batches, last-mile deliveries, Jira tickets, Slack alerts, knowledge base, and telemetry",
        security: [{ cookieAuth: [] }],
        responses: {
          "200": {
            description: "Full operational dashboard snapshot",
          },
          "401": {
            description: "Authentication required",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/conversations": {
      get: {
        tags: ["Conversations"],
        summary: "List visible voice conversations (RBAC-scoped by user role)",
        security: [{ cookieAuth: [] }],
        parameters: [
          {
            name: "operator",
            in: "query",
            required: false,
            description: "Admin-only filter by username (e.g. ALL, jay, rohan, amit). Ignored for operators.",
            schema: {
              type: "string",
              example: "jay",
            },
          },
        ],
        responses: {
          "200": {
            description: "List of visible conversation sessions",
            content: {
              "application/json": {
                example: {
                  conversations: [
                    {
                      id: "hist-jay-88412",
                      title: "Sony Earbuds #88412 Return QC (Shift A)",
                      started_at: "2026-12-01T18:30:00.000Z",
                      ended_at: "2026-12-01T18:35:00.000Z",
                      username: "jay",
                      display_name: "Jay",
                      user_role: "operator",
                      is_current_session: false,
                      message_count: 5,
                    },
                  ],
                },
              },
            },
          },
          "401": {
            description: "Authentication required",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/conversations/{id}/messages": {
      get: {
        tags: ["Conversations"],
        summary: "Fetch ordered transcript messages for a conversation session",
        security: [{ cookieAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            description: "Conversation session ID (e.g. hist-jay-88412 or hist-rohan-88419 for admin testing)",
            schema: {
              type: "string",
              example: "hist-jay-88412",
            },
          },
        ],
        responses: {
          "200": {
            description: "Conversation session metadata and transcript messages",
          },
          "401": {
            description: "Authentication required",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
          "403": {
            description: "Operator attempted to access another user's or historical session",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
                example: {
                  error:
                    "Access denied: operators can only view their own current-session conversations.",
                },
              },
            },
          },
          "404": {
            description: "Conversation not found",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
                example: { error: "Conversation not found." },
              },
            },
          },
        },
      },
    },
    "/knowledge/search": {
      post: {
        tags: ["Knowledge"],
        summary: "Search enterprise SOPs, Slack threads, Jira history, and shift notes (Hybrid RAG)",
        security: [{ cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/KnowledgeSearchRequest" },
              examples: {
                earbudsFraud: {
                  summary: "Audio wearables serial mismatch SOP + Slack",
                  value: {
                    query: "broken box seal earbuds serial number mismatch fraud SOP",
                    sourceType: "ALL",
                  },
                },
                coldChain: {
                  summary: "Cold-chain dairy leakage & batch threshold",
                  value: {
                    query: "leaking dairy cold chain batch defect rate quarantine",
                    sourceType: "SOP_DOC",
                  },
                },
                slackOnly: {
                  summary: "Slack alerts only",
                  value: {
                    query: "PixelMart resealed adhesive swapped earbuds",
                    sourceType: "SLACK_THREAD",
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Top 5 ranked knowledge matches",
          },
          "401": {
            description: "Authentication required",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/knowledge/notes": {
      post: {
        tags: ["Knowledge"],
        summary: "Capture and vector-embed a floor shift knowledge note",
        security: [{ cookieAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ShiftNoteRequest" },
              examples: {
                pixelMartTape: {
                  summary: "PixelMart Rack A2 weak adhesive note",
                  value: {
                    title: "Weak tape adhesive on PixelMart Sony boxes",
                    observation:
                      "Rack A2 PixelMart Sony WF-C700N boxes have weak outer tape glue; always check inner charging case serial before refund.",
                    category: "electronics_audio",
                    author: "Jay (QC Bay A2)",
                  },
                },
                coldBayTemp: {
                  summary: "Cold-storage bay C1 gasket note",
                  value: {
                    title: "Cold Bay C1 door seal condensation",
                    observation:
                      "Inspect outer carton moisture on Batch BATCH-SY-14 dairy returns at Cold Bay C1 before logging transit leakage.",
                    category: "fmcg_perishable",
                    author: "Rohan (Cold Bay C1)",
                  },
                },
              },
            },
          },
        },
        responses: {
          "201": {
            description: "Shift note created and embedded into pgvector",
          },
          "400": {
            description: "Missing title or observation",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
                example: { error: "title and observation are required" },
              },
            },
          },
          "401": {
            description: "Authentication required",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
    "/demo/reset": {
      post: {
        tags: ["Demo"],
        summary: "Reset demo warehouse orders, batches, knowledge, and users to baseline",
        security: [{ cookieAuth: [] }],
        responses: {
          "200": {
            description: "Warehouse database reset to baseline",
            content: {
              "application/json": {
                example: {
                  ok: true,
                  message: "Demo warehouse state reset to initial baseline.",
                },
              },
            },
          },
          "401": {
            description: "Authentication required",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/ErrorResponse" },
              },
            },
          },
        },
      },
    },
  },
} as const;
