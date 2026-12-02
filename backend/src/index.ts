import http from "node:http";
import crypto from "node:crypto";
import express from "express";
import cors from "cors";
import { WebSocketServer } from "ws";
import { config } from "./config.js";
import { initializeSchema } from "./db/pool.js";
import { apiRouter } from "./routes/api.js";
import { attachLiveWebSocketSession } from "./live/liveSessionManager.js";
import { resolveAuthSessionFromRequest } from "./services/authService.js";

const app = express();
app.use(cors({ origin: config.corsOrigin, credentials: true }));
app.use(express.json());
app.use("/api", apiRouter);

app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error("[API Error]", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : "Internal Server Error",
    });
  }
);

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws/live" });

wss.on("connection", async (ws, req) => {
  const auth = await resolveAuthSessionFromRequest(req).catch(() => null);
  if (!auth) {
    ws.send(
      JSON.stringify({
        type: "error",
        code: "AUTH_REQUIRED",
        message: "Please sign in before starting a live voice session.",
      })
    );
    ws.close(1008, "Authentication required");
    return;
  }

  const sessionId = crypto.randomUUID().slice(0, 8);
  console.log(
    `[WS] Client connected: session=${sessionId} user=${auth.user.username} (${auth.user.role})`
  );
  attachLiveWebSocketSession(ws, sessionId, auth).catch((err) => {
    console.error("[WS Session Fatal]", err);
    ws.close();
  });
});

async function start() {
  await initializeSchema();
  server.listen(config.port, () => {
    console.log(
      `[OpsVoice Backend] Listening on http://localhost:${config.port} (Live WS: /ws/live)`
    );
  });
}

start().catch((err) => {
  console.error("[Startup Error]", err);
  process.exit(1);
});
