import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import type { Actor } from "./audit.js";
import type { Db } from "./db.js";

/** A signed-in browser. The cookie holds `id`; the database holds only its hash. */
export interface Session extends Actor {
  csrfToken: string;
  expiresAt: Date;
}

/** A session ends twelve hours after sign-in, whatever its use. */
export const SESSION_HOURS = 12;

const hash = (id: string) => createHash("sha256").update(id).digest();
const token = () => randomBytes(32).toString("base64url");

export async function createSession(db: Db, actor: Actor, now = new Date()): Promise<{ id: string; session: Session }> {
  const id = token();
  const csrfToken = token();
  const expiresAt = new Date(now.getTime() + SESSION_HOURS * 3_600_000);
  // Sign-in is rare, so it is also when ended sessions are swept out.
  await db.query("delete from console.sessions where expires_at <= $1", [now]);
  await db.query(
    "insert into console.sessions (id_hash, github_id, github_login, csrf_token, created_at, last_seen_at, expires_at) " +
      "values ($1, $2, $3, $4, $5, $5, $6)",
    [hash(id), actor.githubId, actor.login, csrfToken, now, expiresAt],
  );
  return { id, session: { ...actor, csrfToken, expiresAt } };
}

interface SessionRow {
  github_id: string | number;
  github_login: string;
  csrf_token: string;
  expires_at: Date | string;
}

export async function findSession(db: Db, id: string, now = new Date()): Promise<Session | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(id)) return null;
  const { rows } = await db.query<SessionRow>(
    "update console.sessions set last_seen_at = $2 where id_hash = $1 and expires_at > $2 " +
      "returning github_id, github_login, csrf_token, expires_at",
    [hash(id), now],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    githubId: Number(row.github_id),
    login: row.github_login,
    csrfToken: row.csrf_token,
    expiresAt: new Date(row.expires_at),
  };
}

export async function endSession(db: Db, id: string): Promise<void> {
  await db.query("delete from console.sessions where id_hash = $1", [hash(id)]);
}

/** Removes sessions that have ended. Returns how many went. */
export async function sweepSessions(db: Db, now = new Date()): Promise<number> {
  const { rows } = await db.query<{ n: string | number }>(
    "with gone as (delete from console.sessions where expires_at <= $1 returning 1) select count(*) as n from gone",
    [now],
  );
  return Number(rows[0]?.n ?? 0);
}

/** How many sessions are signed in right now. */
export async function countSessions(db: Db, now = new Date()): Promise<number> {
  const { rows } = await db.query<{ n: string | number }>("select count(*) as n from console.sessions where expires_at > $1", [now]);
  return Number(rows[0]?.n ?? 0);
}

/** Ends every session of one account, for when it leaves the allowlist. */
export async function endSessionsOf(db: Db, githubId: number): Promise<void> {
  await db.query("delete from console.sessions where github_id = $1", [githubId]);
}

/** Compares two tokens without leaking where they differ. */
export function sameToken(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
