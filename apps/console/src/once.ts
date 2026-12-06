/**
 * A person's form, safe to receive twice (#7027).
 *
 * The page guard (script.ts, #7022) sends a form once per page, but two taps
 * can both leave a phone before the script runs, and a slow page can be
 * reloaded. So every form the console draws (`post` in http/pages.ts)
 * carries a hidden `once` value, made fresh each time it is drawn, and the
 * server claims that value for the person before the write runs:
 *
 * - The first post holds a `pending` row while it runs, and leaves where it
 *   sent the person (`done`).
 * - The same value again, once the first has finished, is sent where the
 *   first went, and nothing runs.
 * - The same value while the first is still running waits for it, briefly,
 *   and then goes where it went.
 * - A first post that was refused (any answer but a redirect or a created
 *   one) takes its row away, so sending it again really sends.
 * - A form with no value (a page opened before this shipped) runs as before.
 *
 * Values belong to a person, so two people's forms never collide. Rows last
 * ten minutes (migrations/0021_form_once.sql).
 */

import { randomBytes } from "node:crypto";

import type { Db } from "./db.js";

/** What a value may be (the table checks the same). */
const VALUE_SHAPE = /^[A-Za-z0-9_-]{16,64}$/;
/** How long a value's row is kept. */
export const ONCE_KEPT_MS = 10 * 60_000;
/** How long a second post waits for the first to finish before it is told the first is still working. */
export const ONCE_WAIT_MS = 20_000;
const ONCE_POLL_MS = 150;

/** A fresh value for a form being drawn. */
export const newOnce = () => randomBytes(18).toString("base64url");

/** The same form was already received and has finished: send the person where the first one went. */
export class Replayed extends Error {
  constructor(readonly location: string) {
    super("That form was already sent.");
  }
}

/** The same form was already received and is still being done after the wait. */
export class StillWorking extends Error {
  constructor() {
    super("Already sent, and still working. Reload in a moment to see how it ended.");
  }
}

export interface Claimed {
  /** Called with where the first post sent the person once it has, or null when it was refused, which frees the value. */
  finish(location: string | null): Promise<void>;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Claims `value` for this person, or throws `Replayed` / `StillWorking`.
 * Null when the form carried no value, or one of the wrong shape: it runs as
 * it did before values existed.
 */
export async function claimOnce(db: Db, githubId: number, value: string | null, now: () => Date, waitMs = ONCE_WAIT_MS): Promise<Claimed | null> {
  if (value === null || !VALUE_SHAPE.test(value)) return null;
  const at = now();
  // Swept as values are claimed, as tool keys are by the hourly pass: a few rows at most, by the created_at index.
  await db.query("delete from console.form_once where created_at < $1", [new Date(at.getTime() - ONCE_KEPT_MS)]);
  const claimed = await db.query("insert into console.form_once (github_id, value, state, created_at) values ($1, $2, 'pending', $3) on conflict do nothing returning value", [githubId, value, at]);
  if (claimed.rows.length === 0) {
    const waitUntil = Date.now() + waitMs;
    for (;;) {
      const { rows } = await db.query<{ state: "pending" | "done"; location: string | null }>("select state, location from console.form_once where github_id = $1 and value = $2", [githubId, value]);
      const row = rows[0];
      // Taken away meanwhile: the first post was refused, so this one may run.
      if (!row) return claimOnce(db, githubId, value, now, Math.max(0, waitUntil - Date.now()));
      if (row.state === "done") throw new Replayed(row.location ?? "/");
      if (Date.now() >= waitUntil) throw new StillWorking();
      await sleep(ONCE_POLL_MS);
    }
  }
  let finished = false;
  return {
    async finish(location) {
      if (finished) return;
      finished = true;
      if (location === null || !location.startsWith("/")) {
        await db.query("delete from console.form_once where github_id = $1 and value = $2 and state = 'pending'", [githubId, value]);
      } else {
        await db.query("update console.form_once set state = 'done', location = $3 where github_id = $1 and value = $2", [githubId, value, location]);
      }
    },
  };
}
