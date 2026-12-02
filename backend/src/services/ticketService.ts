import { config } from "../config.js";
import { pool } from "../db/pool.js";

export interface CreateTicketInput {
  summary: string;
  description: string;
  priority: "P0" | "P1" | "P2" | "P3";
  category:
    | "VENDOR_FRAUD"
    | "BATCH_DEFECT"
    | "COLD_CHAIN_BREACH"
    | "QC_ESCALATION"
    | "DAMAGED_TRANSIT";
  orderId?: string;
  sellerId?: string;
  citedSources?: string[];
}

async function mirrorToJiraCloud(
  ticketKey: string,
  input: CreateTicketInput
): Promise<string | null> {
  if (!config.jiraBaseUrl || !config.jiraEmail || !config.jiraApiToken) {
    return null;
  }
  try {
    const auth = Buffer.from(
      `${config.jiraEmail}:${config.jiraApiToken}`
    ).toString("base64");
    const res = await fetch(`${config.jiraBaseUrl}/rest/api/3/issue`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        fields: {
          project: { key: config.jiraProjectKey },
          summary: `[${ticketKey}] ${input.summary}`,
          issuetype: { name: "Task" },
          description: {
            type: "doc",
            version: 1,
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: input.description }],
              },
            ],
          },
        },
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { key?: string };
    return data.key ? `${config.jiraBaseUrl}/browse/${data.key}` : null;
  } catch {
    return null;
  }
}

export async function createJiraTicket(input: CreateTicketInput) {
  const { rows: countRows } = await pool.query<{ next_num: number }>(
    `SELECT COALESCE(MAX(id), 0) + 1040 AS next_num FROM jira_tickets`
  );
  const ticketKey = `OPS-${countRows[0].next_num}`;
  const externalUrl = await mirrorToJiraCloud(ticketKey, input);

  const { rows } = await pool.query(
    `INSERT INTO jira_tickets
      (ticket_key, summary, description, priority, category, status, order_id, seller_id, cited_sources, external_url)
     VALUES ($1, $2, $3, $4, $5, 'OPEN', $6, $7, $8::jsonb, $9)
     RETURNING *`,
    [
      ticketKey,
      input.summary,
      input.description,
      input.priority,
      input.category,
      input.orderId || null,
      input.sellerId || null,
      JSON.stringify(input.citedSources || []),
      externalUrl,
    ]
  );

  return {
    success: true,
    adapterMode: externalUrl ? "postgres+jira_cloud" : "postgres_proxy",
    ticket: rows[0],
  };
}

export async function listJiraTickets() {
  const { rows } = await pool.query(
    `SELECT * FROM jira_tickets ORDER BY created_at DESC, id DESC`
  );
  return rows;
}
