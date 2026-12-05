/**
 * Keys that make an agent's write safe to send again (#6886).
 *
 * A call that came back as a 502 or a timeout leaves its agent unable to
 * tell whether the change was made: the console may have made it and lost
 * only the answer. So each writing tool takes an optional `key`, made up by
 * the agent once per write it means to make. The first call with a key
 * holds a row while it runs and leaves its answer there; the same key sent
 * again is handed that answer, and nothing is written twice. A call that is
 * refused or fails takes its row away, so sending it again really writes.
 *
 * Keys belong to a connection, so two people's agents can never collide on
 * one. Rows last a day (migrations/0013_repeat_writes.sql).
 */

import { createHash } from "node:crypto";

import type { Db } from "./db.js";
import { NotValid } from "./github-act.js";

export const KEY_LEAST = 8;
export const KEY_MOST = 100;
/** How long a key's row is kept. */
const KEPT_MS = 24 * 3_600_000;
/**
 * A row still pending after this long belongs to a call that will never
 * finish: no request is answered after 30 seconds (server.requestTimeout),
 * and a stopping process is cut off sooner. Its key is then free again.
 */
export const PENDING_GIVEN_UP_MS = 60_000;

/** The words every keyed tool's description ends with. */
export const KEY_ADVICE =
  ' Give "key", a text you make up once for this one change (a random 16 letters will do): if a call\'s outcome is unknown (a 502, "Bad Gateway", a timeout, "send this again"), send it again with the same key and the same arguments. A change already made is not made twice, and you are handed its first answer.';

/** The argument every keyed tool takes. */
export const KEY_FIELD = {
  type: "string",
  description: `Made up by you once per change you mean to make, ${KEY_LEAST} to ${KEY_MOST} characters. Send a call again with the same key when you cannot tell whether it went through; the change is made once.`,
  max: KEY_MOST,
  optional: true,
} as const;

/** The first call with this key has not finished. The message is for the agent. */
export class KeyBusy extends Error {}

interface Answer {
  result: unknown;
  target?: number | null;
}

const hashOf = (args: unknown) => createHash("sha256").update(JSON.stringify(args)).digest("hex");

interface KeyRow {
  args_hash: string;
  state: "pending" | "done";
  result: string | null;
  target: number | null;
}

/**
 * Runs `work` once for this connection, tool and key. `args` is what the
 * call carried besides its key, in the order its tool reads it.
 */
export async function onceForKey(
  db: Db,
  call: { connectionId: number; tool: string; key: string; args: unknown; now: Date },
  work: () => Promise<Answer>,
): Promise<Answer> {
  const { connectionId, tool, key, now } = call;
  if (key.length < KEY_LEAST) throw new NotValid(`"key" is too short: make up one of at least ${KEY_LEAST} characters.`);
  const hash = hashOf(call.args);
  const claimed = await db.query(
    "insert into console.tool_keys (connection_id, tool, key, args_hash, state, created_at) values ($1, $2, $3, $4, 'pending', $5) on conflict do nothing returning key",
    [connectionId, tool, key, hash, now],
  );
  if (claimed.rows.length === 0) {
    const { rows } = await db.query<KeyRow>("select args_hash, state, result, target from console.tool_keys where connection_id = $1 and tool = $2 and key = $3", [connectionId, tool, key]);
    const row = rows[0];
    // Taken away between the two reads: the first call failed, so this one may run.
    if (!row) return onceForKey(db, call, work);
    if (row.args_hash !== hash) throw new NotValid(`That key was already used for a different ${tool} call. Make up a new key for a new change.`);
    if (row.state === "done") return { result: JSON.parse(row.result ?? "null") as unknown, target: row.target };
    const given = await db.query(
      "update console.tool_keys set created_at = $4 where connection_id = $1 and tool = $2 and key = $3 and state = 'pending' and created_at < $5 returning key",
      [connectionId, tool, key, now, new Date(now.getTime() - PENDING_GIVEN_UP_MS)],
    );
    if (given.rows.length === 0) throw new KeyBusy("The first call with this key is still running. Ask again in a few seconds, with the same key.");
  }
  let answer: Answer;
  try {
    answer = await work();
  } catch (error) {
    // Nothing was made, so the key is free for the call to be sent again.
    await db.query("delete from console.tool_keys where connection_id = $1 and tool = $2 and key = $3 and state = 'pending'", [connectionId, tool, key]).catch(() => {});
    throw error;
  }
  await db.query("update console.tool_keys set state = 'done', result = $4, target = $5 where connection_id = $1 and tool = $2 and key = $3", [
    connectionId,
    tool,
    key,
    JSON.stringify(answer.result ?? null),
    answer.target ?? null,
  ]);
  return answer;
}

/** Forgets keys older than a day. The hourly pass calls it. */
export async function sweepKeys(db: Db, now = new Date()): Promise<void> {
  await db.query("delete from console.tool_keys where created_at < $1", [new Date(now.getTime() - KEPT_MS)]);
}
