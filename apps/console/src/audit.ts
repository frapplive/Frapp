import type { Db } from "./db.js";

export interface Actor {
  githubId: number;
  login: string;
}

/**
 * Every sign-in, refusal and write leaves a row. `detail` holds ids and
 * counts, never a token or anything a member wrote.
 */
export async function audit(
  db: Db,
  action: string,
  actor: Actor | null,
  detail: Record<string, string | number | boolean | null> = {},
): Promise<void> {
  await db.query(
    "insert into console.audit_log (actor_github_id, actor_login, action, detail) values ($1, $2, $3, $4::jsonb)",
    [actor?.githubId ?? null, actor?.login ?? null, action, JSON.stringify(detail)],
  );
}
