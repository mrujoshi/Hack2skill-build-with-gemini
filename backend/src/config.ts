import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.resolve(__dirname, "../../.env");
dotenv.config({ path: ENV_PATH, override: true });

function reloadEnv() {
  dotenv.config({ path: ENV_PATH, override: true });
}

export const config = {
  port: Number(process.env.PORT || 4000),
  corsOrigin: process.env.CORS_ORIGIN || "http://localhost:5173",
  databaseUrl:
    process.env.DATABASE_URL ||
    "postgresql://opsvoice:opsvoice_dev_password@localhost:5433/opsvoice_db",
  get useVertexAi() {
    return process.env.USE_VERTEXAI === "true";
  },
  get geminiApiKey() {
    return (process.env.GEMINI_API_KEY || "").trim();
  },
  get googleCloudProject() {
    return (process.env.GOOGLE_CLOUD_PROJECT || "").trim();
  },
  get googleCloudLocation() {
    return (process.env.GOOGLE_CLOUD_LOCATION || "us-central1").trim();
  },
  get liveModel() {
    return (
      process.env.GEMINI_LIVE_MODEL || "gemini-3.1-flash-live-preview"
    ).trim();
  },
  embeddingModel: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001",
  slackWebhookUrl: process.env.SLACK_WEBHOOK_URL || "",
  jiraBaseUrl: process.env.JIRA_BASE_URL || "",
  jiraEmail: process.env.JIRA_EMAIL || "",
  jiraApiToken: process.env.JIRA_API_TOKEN || "",
  jiraProjectKey: process.env.JIRA_PROJECT_KEY || "OPS",
};

export function hasAiCredentials(): boolean {
  reloadEnv();
  if (config.useVertexAi) {
    return Boolean(config.googleCloudProject && config.googleCloudLocation);
  }
  return Boolean(
    config.geminiApiKey &&
      config.geminiApiKey !== "your_google_ai_studio_api_key_here"
  );
}

export function createGenAiClient(): GoogleGenAI {
  reloadEnv();
  if (config.useVertexAi) {
    return new GoogleGenAI({
      vertexai: true,
      project: config.googleCloudProject,
      location: config.googleCloudLocation,
    });
  }
  if (!hasAiCredentials()) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Copy .env.example to .env and set GEMINI_API_KEY (or set USE_VERTEXAI=true)."
    );
  }
  return new GoogleGenAI({ apiKey: config.geminiApiKey });
}
