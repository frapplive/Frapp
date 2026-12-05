/**
 * Keys that make an agent's write safe to send again (#6886).
 *
 * A call that came back as a 502 or a timeout leaves its agent unable to
 * tell whether the change was made: the console may have made it and lost
 * only the answer. So each writing tool takes an optional `key`, made up by
 * the agent once per write it means to make. The first call with a key
 * holds a row while it runs and leaves its answer there; the same key sent
 * again is handed that answer, and nothing is written twice.
 *
 * A claimed key is never run a second time. A call refused before it wrote
 * anything (`beforeAnyWrite`) takes its row away, so sending it again really
 * writes. A call that failed any other way may have written part of its
 * change first (a plan comment posted, then the database failed; a GitHub
 * request that timed out after GitHub stored it), and one whose process
 * stopped mid-call never says: both leave the key `unknown`, and a repeat is
 * told to look before making the change again with a new key.
 *
 * Keys belong to a connection, so two people's agents can never collide on
 * one. Rows last a day (migrations/0013_repeat_writes.sql).
 */

import { createHash } from "node:crypto";

import type { Db } from "./db.js";
import { NotValid } from "./github-act.js";

/** What a key may be: 8 to 100 visible ASCII characters (the table checks the same). */
const KEY_SHAPE = /^[!-~]{8,100}$/;
export const KEY_MOST = 100;
/** How long a key's row is kept. */
export const KEPT_MS = 24 * 3_600_000;
/**
 * A row still pending after this long belongs to a call that is not coming
 * back: its process stopped (a stopping process is cut off after eight
 * seconds, drain.ts), or it is stuck far beyond any GitHub timeout. Its
 * outcome is then unknown. It is never run again.
 */
export const PENDING_GIVEN_UP_MS = 120_000;

/** The words every keyed tool's description ends with. */
export const KEY_ADVICE =
  ' Give "key", a text you make up once for this one change (16 random letters will do): if a call\'s outcome is unknown (a 502, "Bad Gateway", a timeout, not_ready), send it again with the same key and the same arguments. A change already made is not made twice, and you are handed its first answer.';

/** The argument every keyed tool takes. */
export const KEY_FIELD = {
  type: "string",
  description: `Made up by you once per change you mean to make: 8 to ${KEY_MOST} letters, digits or punctuation, no spaces. Send a call again with the same key when you cannot tell whether it went through; the change is made once.`,
  max: KEY_MOST,
  optional: true,
} as const;

/** The first call with this key has not finished. The message is for the agent. */
export class KeyBusy extends Error {}

/** The first call with this key stopped partway, so whether it made the change is not known. The message is for the agent. */
export class KeyUnknown extends Error {}

interface Answer {
  result: unknown;
  target?: number | null;
}

const hashOf = (args: unknown) => createHash("sha256").update(JSON.stringify(args)).digest("hex");

interface KeyRow {
  args_hash: string;
  state: "pending" | "done" | "unknown";
  result: string | null;
  target: number | null;
  created_at: Date | string;
}

const UNKNOWN_WORDS =
  "The first call with this key stopped partway (the console restarted, or GitHub or the database failed), so it may or may not have made the change. Look first (get_issue, read_notes, list_accounts), and if it is not there, make it again with a new key.";

/**
 * Runs `work` once for this connection, tool and key. `args` is what the
 * call carried besides its key, in the order its tool reads it.
 * `beforeAnyWrite` says whether an error is a refusal raised before the
 * tool wrote anything, which frees the key.
 */
export async function onceForKey(
  db: Db,
  call: { connectionId: number; tool: string; key: string; args: unknown; now: Date; beforeAnyWrite: (error: unknown) => boolean },
  work: () => Promise<Answer>,
): Promise<Answer> {
  const { connectionId, tool, key, now } = call;
  if (!KEY_SHAPE.test(key)) throw new NotValid(`"key" must be 8 to ${KEY_MOST} letters, digits or punctuation, with no spaces.`);
  const hash = hashOf(call.args);
  const where = [connectionId, tool, key] as const;
  const claimed = await db.query(
    "insert into console.tool_keys (connection_id, tool, key, args_hash, state, created_at) values ($1, $2, $3, $4, 'pending', $5) on conflict do nothing returning key",
    [...where, hash, now],
  );
  if (claimed.rows.length === 0) {
    const { rows } = await db.query<KeyRow>("select args_hash, state, result, target, created_at from console.tool_keys where connection_id = $1 and tool = $2 and key = $3", [...where]);
    const row = rows[0];
    // Taken away between the two reads: the first call was refused before it wrote, so this one may run.
    if (!row) return onceForKey(db, call, work);
    if (row.args_hash !== hash) throw new NotValid(`That key was already used for a different ${tool} call. Make up a new key for a new change.`);
    if (row.state === "done") return { result: JSON.parse(row.result ?? "null") as unknown, target: row.target };
    if (row.state === "unknown") throw new KeyUnknown(UNKNOWN_WORDS);
    if (now.getTime() - new Date(row.created_at).getTime() > PENDING_GIVEN_UP_MS) {
      await db.query("update console.tool_keys set state = 'unknown' where connection_id = $1 and tool = $2 and key = $3 and state = 'pending'", [...where]);
      throw new KeyUnknown(UNKNOWN_WORDS);
    }
    throw new KeyBusy("The first call with this key is still running. Ask again in a few seconds, with the same key.");
  }
  let answer: Answer;
  try {
    answer = await work();
  } catch (error) {
    // Refused before it wrote: the key is free for the call to be sent again. Otherwise the change may be half made.
    const after = call.beforeAnyWrite(error)
      ? "delete from console.tool_keys where connection_id = $1 and tool = $2 and key = $3 and state = 'pending'"
      : "update console.tool_keys set state = 'unknown' where connection_id = $1 and tool = $2 and key = $3 and state = 'pending'";
    await db.query(after, [...where]).catch(() => {});
    throw error;
  }
  await db.query("update console.tool_keys set state = 'done', result = $4, target = $5 where connection_id = $1 and tool = $2 and key = $3", [
    ...where,
    JSON.stringify(answer.result ?? null),
    answer.target ?? null,
  ]);
  return answer;
}

/** Forgets keys older than a day. The hourly pass calls it. */
export async function sweepKeys(db: Db, now = new Date()): Promise<void> {
  await db.query("delete from console.tool_keys where created_at < $1", [new Date(now.getTime() - KEPT_MS)]);
}
