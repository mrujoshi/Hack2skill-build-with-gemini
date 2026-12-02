import crypto from "node:crypto";
import type { IncomingMessage } from "node:http";
import { pool } from "../db/pool.js";

export type UserRole = "admin" | "operator";

export interface AuthenticatedUser {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  hubLocation: string;
}

export interface AuthSessionContext {
  token: string;
  user: AuthenticatedUser;
}

export const SESSION_COOKIE_NAME = "opsvoice_session";
const SESSION_TTL_HOURS = 12;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

export async function loginWithCredentials(
  username: string,
  password: string
): Promise<AuthSessionContext | null> {
  const cleanUser = username.trim().toLowerCase();
  const { rows } = await pool.query<{
    id: number;
    username: string;
    display_name: string;
    role: UserRole;
    password_hash: string;
    hub_location: string;
  }>(
    `SELECT id, username, display_name, role, password_hash, hub_location
     FROM users
     WHERE LOWER(username) = $1
     LIMIT 1`,
    [cleanUser]
  );

  if (rows.length === 0) return null;
  const userRow = rows[0];
  if (!verifyPassword(password, userRow.password_hash)) {
    return null;
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000);

  await pool.query(
    `INSERT INTO auth_sessions (token, user_id, expires_at)
     VALUES ($1, $2, $3)`,
    [token, userRow.id, expiresAt]
  );

  return {
    token,
    user: {
      id: userRow.id,
      username: userRow.username,
      displayName: userRow.display_name,
      role: userRow.role,
      hubLocation: userRow.hub_location,
    },
  };
}

export async function resolveAuthSessionFromRequest(
  req: IncomingMessage
): Promise<AuthSessionContext | null> {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;

  const { rows } = await pool.query<{
    token: string;
    id: number;
    username: string;
    display_name: string;
    role: UserRole;
    hub_location: string;
  }>(
    `SELECT s.token, u.id, u.username, u.display_name, u.role, u.hub_location
     FROM auth_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > NOW()
     LIMIT 1`,
    [token]
  );

  if (rows.length === 0) return null;
  const row = rows[0];
  return {
    token: row.token,
    user: {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      role: row.role,
      hubLocation: row.hub_location,
    },
  };
}

export async function revokeAuthSession(token: string): Promise<void> {
  await pool.query(
    `UPDATE auth_sessions SET revoked_at = NOW() WHERE token = $1 AND revoked_at IS NULL`,
    [token]
  );
  await pool.query(
    `UPDATE conversation_sessions SET ended_at = COALESCE(ended_at, NOW()) WHERE auth_session_token = $1`,
    [token]
  );
}
