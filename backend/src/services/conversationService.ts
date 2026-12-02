import { pool } from "../db/pool.js";
import type { AuthSessionContext } from "./authService.js";

export async function createConversationSession(params: {
  id: string;
  authSessionToken: string;
  userId: number;
  title?: string;
}) {
  await pool.query(
    `INSERT INTO conversation_sessions (id, auth_session_token, user_id, title)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO NOTHING`,
    [
      params.id,
      params.authSessionToken,
      params.userId,
      params.title || "Returns QC Voice Session",
    ]
  );
}

export async function appendConversationMessage(params: {
  conversationId: string;
  role: "user" | "agent" | "system" | "tool";
  content: string;
  metadata?: Record<string, unknown>;
}) {
  const clean = params.content.trim();
  if (!clean) return;
  await pool.query(
    `INSERT INTO conversation_messages (conversation_id, role, content, metadata)
     VALUES ($1, $2, $3, $4::jsonb)`,
    [
      params.conversationId,
      params.role,
      clean,
      JSON.stringify(params.metadata || {}),
    ]
  );
}

export async function endConversationSession(conversationId: string) {
  await pool.query(
    `UPDATE conversation_sessions SET ended_at = COALESCE(ended_at, NOW()) WHERE id = $1`,
    [conversationId]
  );
}

export async function listVisibleConversations(
  auth: AuthSessionContext,
  filterOperator?: string
) {
  if (auth.user.role === "admin") {
    const params: unknown[] = [auth.token];
    const opClause =
      filterOperator && filterOperator !== "ALL"
        ? `WHERE LOWER(u.username) = LOWER($2)`
        : "";
    if (opClause) params.push(filterOperator);

    const { rows } = await pool.query(
      `SELECT
         cs.id,
         cs.title,
         cs.started_at,
         cs.ended_at,
         u.username,
         u.display_name,
         u.role AS user_role,
         (cs.auth_session_token = $1 OR (a.revoked_at IS NULL AND a.expires_at > NOW() AND cs.ended_at IS NULL)) AS is_current_session,
         COUNT(cm.id)::int AS message_count
       FROM conversation_sessions cs
       JOIN users u ON u.id = cs.user_id
       JOIN auth_sessions a ON a.token = cs.auth_session_token
       LEFT JOIN conversation_messages cm ON cm.conversation_id = cs.id
       ${opClause}
       GROUP BY cs.id, u.username, u.display_name, u.role, a.revoked_at, a.expires_at
       ORDER BY cs.started_at DESC
       LIMIT 50`,
      params
    );
    return rows;
  }

  // Operator: strictly scoped to THEIR OWN conversations in the CURRENT login session
  const { rows } = await pool.query(
    `SELECT
       cs.id,
       cs.title,
       cs.started_at,
       cs.ended_at,
       u.username,
       u.display_name,
       u.role AS user_role,
       TRUE AS is_current_session,
       COUNT(cm.id)::int AS message_count
     FROM conversation_sessions cs
     JOIN users u ON u.id = cs.user_id
     LEFT JOIN conversation_messages cm ON cm.conversation_id = cs.id
     WHERE cs.user_id = $1 AND cs.auth_session_token = $2
     GROUP BY cs.id, u.username, u.display_name, u.role
     ORDER BY cs.started_at DESC`,
    [auth.user.id, auth.token]
  );
  return rows;
}

export async function getConversationMessagesForUser(
  auth: AuthSessionContext,
  conversationId: string
): Promise<{
  allowed: boolean;
  session: Record<string, unknown> | null;
  messages: Array<Record<string, unknown>>;
}> {
  const { rows: sessionRows } = await pool.query(
    `SELECT cs.*, u.username, u.display_name, u.role AS user_role
     FROM conversation_sessions cs
     JOIN users u ON u.id = cs.user_id
     WHERE cs.id = $1
     LIMIT 1`,
    [conversationId]
  );

  if (sessionRows.length === 0) {
    return { allowed: true, session: null, messages: [] };
  }

  const sess = sessionRows[0];
  if (
    auth.user.role !== "admin" &&
    (sess.user_id !== auth.user.id || sess.auth_session_token !== auth.token)
  ) {
    return { allowed: false, session: null, messages: [] };
  }

  const { rows: msgRows } = await pool.query(
    `SELECT id, conversation_id, role, content, metadata, created_at
     FROM conversation_messages
     WHERE conversation_id = $1
     ORDER BY id ASC`,
    [conversationId]
  );

  return {
    allowed: true,
    session: sess,
    messages: msgRows,
  };
}
