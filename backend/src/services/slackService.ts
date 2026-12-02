import { config } from "../config.js";
import { pool } from "../db/pool.js";

export interface PostSlackInput {
  channel: string;
  message: string;
  severity: "info" | "warning" | "critical";
  orderId?: string;
}

async function mirrorToSlackWebhook(input: PostSlackInput): Promise<boolean> {
  if (!config.slackWebhookUrl) return false;
  try {
    const emoji =
      input.severity === "critical"
        ? ":rotating_light:"
        : input.severity === "warning"
        ? ":warning:"
        : ":information_source:";
    const res = await fetch(config.slackWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: `${emoji} *[${input.channel}]* ${input.message}`,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function postSlackAlert(input: PostSlackInput) {
  const normalizedChannel = input.channel.startsWith("#")
    ? input.channel
    : `#${input.channel}`;
  const externalSynced = await mirrorToSlackWebhook({
    ...input,
    channel: normalizedChannel,
  });

  const { rows } = await pool.query(
    `INSERT INTO slack_messages (channel, sender, role, message, severity, order_id, external_synced)
     VALUES ($1, 'OpsVoice Agent', 'AI QC Copilot (Gemini Live)', $2, $3, $4, $5)
     RETURNING *`,
    [
      normalizedChannel,
      input.message,
      input.severity,
      input.orderId || null,
      externalSynced,
    ]
  );

  return {
    success: true,
    adapterMode: externalSynced ? "postgres+slack_webhook" : "postgres_proxy",
    slackMessage: rows[0],
  };
}

export async function listSlackMessages() {
  const { rows } = await pool.query(
    `SELECT * FROM slack_messages ORDER BY created_at DESC, id DESC`
  );
  return rows;
}
