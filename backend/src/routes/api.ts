import { Router, type NextFunction, type Request, type Response } from "express";
import swaggerUi from "swagger-ui-express";
import { config, hasAiCredentials } from "../config.js";
import { openApiSpec } from "../docs/openapi.js";
import { seedDatabase } from "../db/seed.js";
import { getAdminAuditReport, getTelemetrySummary } from "../services/auditService.js";
import {
  loginWithCredentials,
  resolveAuthSessionFromRequest,
  revokeAuthSession,
  SESSION_COOKIE_NAME,
  type AuthSessionContext,
} from "../services/authService.js";
import {
  getConversationMessagesForUser,
  listVisibleConversations,
} from "../services/conversationService.js";
import {
  captureShiftNote,
  listKnowledgeChunks,
  searchEnterpriseKnowledge,
} from "../services/knowledgeService.js";
import { listSlackMessages } from "../services/slackService.js";
import { listJiraTickets } from "../services/ticketService.js";
import { getWmsSnapshot } from "../services/wmsService.js";
import { listDeliveriesSnapshot } from "../services/deliveryService.js";
import { listCatalogSnapshot } from "../services/catalogService.js";

interface AuthedRequest extends Request {
  auth?: AuthSessionContext;
}

async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const auth = await resolveAuthSessionFromRequest(req);
    if (!auth) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    req.auth = auth;
    next();
  } catch (err) {
    next(err);
  }
}

export const apiRouter = Router();

apiRouter.get("/openapi.json", (_req, res) => {
  res.json(openApiSpec);
});

apiRouter.use(
  "/docs",
  swaggerUi.serve,
  swaggerUi.setup(openApiSpec, {
    customSiteTitle: "OpsVoice Copilot · Swagger API Docs",
    swaggerOptions: {
      withCredentials: true,
      persistAuthorization: true,
    },
  })
);

apiRouter.get("/health", (_req, res) => {
  res.json({
    ok: true,
    provider: config.useVertexAi ? "Vertex AI" : "Google AI Studio",
    model: config.liveModel,
    aiConfigured: hasAiCredentials(),
    integrations: {
      wms: "postgres_proxy",
      jira: config.jiraBaseUrl ? "postgres+jira_cloud" : "postgres_proxy",
      slack: config.slackWebhookUrl ? "postgres+slack_webhook" : "postgres_proxy",
    },
  });
});

apiRouter.post("/auth/login", async (req, res, next) => {
  try {
    const username = String(req.body?.username || "");
    const password = String(req.body?.password || "");
    if (!username.trim() || !password) {
      res.status(400).json({ error: "Username and password are required." });
      return;
    }

    const session = await loginWithCredentials(username, password);
    if (!session) {
      res.status(401).json({ error: "Invalid username or password." });
      return;
    }

    res.cookie(SESSION_COOKIE_NAME, session.token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 12 * 3600 * 1000,
    });
    res.json({ user: session.user });
  } catch (err) {
    next(err);
  }
});

apiRouter.post("/auth/logout", async (req, res, next) => {
  try {
    const auth = await resolveAuthSessionFromRequest(req);
    if (auth) {
      await revokeAuthSession(auth.token);
    }
    res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/auth/me", async (req, res, next) => {
  try {
    const auth = await resolveAuthSessionFromRequest(req);
    if (!auth) {
      res.status(401).json({ user: null });
      return;
    }
    res.json({ user: auth.user });
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/dashboard", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const [wms, deliveries, catalog, tickets, slack, knowledge, telemetry] = await Promise.all([
      getWmsSnapshot(),
      listDeliveriesSnapshot(),
      listCatalogSnapshot(),
      listJiraTickets(),
      listSlackMessages(),
      listKnowledgeChunks(),
      getTelemetrySummary(req.auth!),
    ]);
    res.json({
      wms,
      deliveries,
      catalog,
      tickets,
      slack,
      knowledge,
      telemetry,
    });
  } catch (err) {
    next(err);
  }
});

apiRouter.get(
  "/conversations",
  requireAuth,
  async (req: AuthedRequest, res, next) => {
    try {
      const operatorFilter = req.query.operator
        ? String(req.query.operator)
        : undefined;
      const conversations = await listVisibleConversations(
        req.auth!,
        operatorFilter
      );
      res.json({ conversations });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.get(
  "/conversations/:id/messages",
  requireAuth,
  async (req: AuthedRequest, res, next) => {
    try {
      const data = await getConversationMessagesForUser(
        req.auth!,
        String(req.params.id)
      );
      if (!data.allowed) {
        res.status(403).json({
          error:
            "Access denied: operators can only view their own current-session conversations.",
        });
        return;
      }
      if (!data.session) {
        res.status(404).json({ error: "Conversation not found." });
        return;
      }
      res.json({ session: data.session, messages: data.messages });
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.post("/knowledge/search", requireAuth, async (req, res, next) => {
  try {
    const query = String(req.body?.query || "");
    const sourceType = req.body?.sourceType
      ? String(req.body.sourceType)
      : undefined;
    const matches = await searchEnterpriseKnowledge(query, sourceType, 5);
    res.json({ matches });
  } catch (err) {
    next(err);
  }
});

apiRouter.post("/knowledge/notes", requireAuth, async (req, res, next) => {
  try {
    const { title, observation, category, author } = req.body || {};
    if (!title || !observation) {
      res.status(400).json({ error: "title and observation are required" });
      return;
    }
    const note = await captureShiftNote({
      title: String(title),
      observation: String(observation),
      category: String(category || "warehouse_ops"),
      author: author ? String(author) : undefined,
    });
    res.status(201).json({ note });
  } catch (err) {
    next(err);
  }
});

apiRouter.get("/audit", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    if (req.auth!.user.role !== "admin") {
      res.status(403).json({ error: "Admin access required for audit trail." });
      return;
    }
    const report = await getAdminAuditReport();
    res.json(report);
  } catch (err) {
    next(err);
  }
});

apiRouter.post("/demo/reset", requireAuth, async (_req, res, next) => {
  try {
    await seedDatabase({ cleanReset: true });
    res.json({ ok: true, message: "Demo warehouse state reset to initial baseline." });
  } catch (err) {
    next(err);
  }
});
