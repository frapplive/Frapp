/**
 * A person's form, safe to receive twice (#7027).
 *
 * The page guard (script.ts, #7022) sends a form once per page, but two taps
 * can both leave a phone before the script runs, and a slow page can be
 * reloaded. So every form the console draws (`post` in http/pages.ts)
 * carries a hidden `once` value, made fresh each time it is drawn (and again
 * when a page comes back from the browser's Back cache, script.ts), and the
 * server claims that value for the person before the write runs:
 *
 * - The first post holds a `pending` row while it runs.
 * - The same value again, once the first has finished, is sent where the
 *   first went, and nothing runs.
 * - The same value while the first is still running waits for it, briefly,
 *   and then goes where it went.
 * - A form with no value (a page opened before this shipped) runs as before.
 *
 * The row is settled from how the first post was answered, once its work has
 * ended (`handle` in http/server.ts), never from the browser going away
 * meanwhile: a redirect or a created answer keeps where it sent the person;
 * a React page's write answered 2xx JSON with no `problem` (or that says
 * `done: true`) is done, with
 * nowhere to send a repeat (#7787: before, it read as a refusal, so a Retry
 * ran it twice); a refusal (a 4xx, or 2xx JSON that said a `problem`, said
 * before anything was written) takes the row away, so
 * sending it again really sends; a failure (a 5xx) may have written part of
 * its change, so the row is `unknown` and a repeat is told to look first, as
 * tool-keys.ts does for an agent's keys. A row still pending after two
 * minutes belongs to a post that is not coming back (the process stopped),
 * and is `unknown` too.
 *
 * A React page's press reads its value's state with `onceState` when its
 * answer is slow or lost (`GET /once.json`, web/kit/press.tsx), so it says
 * "Not sent" only once the console confirms the press never landed (#7787).
 *
 * Values belong to a person, so two people's forms never collide. Rows last
 * ten minutes (migrations/0021_form_once.sql).
 */

import { randomBytes } from "node:crypto";

import type { Db } from "./db.js";
import { PENDING_GIVEN_UP_MS } from "./tool-keys.js";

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
  /** Null when the first post was a React page's write that said nowhere to go: it was done, and the page stays. */
  constructor(readonly location: string | null) {
    super("That form was already sent.");
  }
}

/** The same form was already received and is still being done after the wait. */
export class StillWorking extends Error {
  constructor() {
    super("This was already sent and is still being done. Open the page again in a moment to see how it ended.");
  }
}

/** The same form was already received, and its first post failed partway: whether it made the change is not known. */
export class OutcomeUnknown extends Error {
  constructor() {
    super("This was already sent once, and the console failed while doing it, so it may or may not have gone through. Open the page to check, and send it again from there if it is not done.");
  }
}

/**
 * How the first post was answered: done, with where it sent the person (null for a React page's write that said
 * nowhere), a refusal before anything was written, or a failure.
 */
export type Outcome = { kept: string | null } | "refused" | "unknown";

export interface Claimed {
  /** Settles the row once the post's work has ended. */
  finish(outcome: Outcome): Promise<void>;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Claims `value` for this person, or throws `Replayed`, `StillWorking` or
 * `OutcomeUnknown`. Null when the form carried no value, or one of the wrong
 * shape: it runs as it did before values existed.
 */
export async function claimOnce(db: Db, githubId: number, value: string | null, now: () => Date, waitMs = ONCE_WAIT_MS): Promise<Claimed | null> {
  if (value === null || !VALUE_SHAPE.test(value)) return null;
  const at = now();
  // Swept as values are claimed: a few rows at most, by the created_at index.
  await db.query("delete from console.form_once where created_at < $1", [new Date(at.getTime() - ONCE_KEPT_MS)]);
  const claimed = await db.query("insert into console.form_once (github_id, value, state, created_at) values ($1, $2, 'pending', $3) on conflict do nothing returning value", [githubId, value, at]);
  if (claimed.rows.length === 0) {
    const waitUntil = Date.now() + waitMs;
    for (;;) {
      const { rows } = await db.query<{ state: "pending" | "done" | "unknown"; location: string | null; created_at: Date | string }>(
        "select state, location, created_at from console.form_once where github_id = $1 and value = $2",
        [githubId, value],
      );
      const row = rows[0];
      // Taken away meanwhile: the first post was refused, so this one may run.
      if (!row) return claimOnce(db, githubId, value, now, Math.max(0, waitUntil - Date.now()));
      if (row.state === "done") throw new Replayed(row.location);
      if (row.state === "unknown") throw new OutcomeUnknown();
      if (now().getTime() - new Date(row.created_at).getTime() > PENDING_GIVEN_UP_MS) {
        await db.query("update console.form_once set state = 'unknown' where github_id = $1 and value = $2 and state = 'pending'", [githubId, value]);
        throw new OutcomeUnknown();
      }
      if (Date.now() >= waitUntil) throw new StillWorking();
      await sleep(ONCE_POLL_MS);
    }
  }
  let finished = false;
  return {
    async finish(outcome) {
      if (finished) return;
      finished = true;
      const where = [githubId, value] as const;
      if (outcome === "refused") await db.query("delete from console.form_once where github_id = $1 and value = $2 and state = 'pending'", [...where]);
      else if (outcome === "unknown") await db.query("update console.form_once set state = 'unknown' where github_id = $1 and value = $2 and state = 'pending'", [...where]);
      else await db.query("update console.form_once set state = 'done', location = $3 where github_id = $1 and value = $2", [...where, outcome.kept]);
    },
  };
}

/** What a JSON answer said: done (no `problem`), or a refusal. Null for an answer that was not JSON. */
export type JsonSaid = "done" | "problem" | null;

/**
 * What a JSON answer's body said: a `problem` is a refusal, anything else done. An answer that says `done: true` was
 * done even with a problem beside it (the usage sign-in stored, its meter not read: http/meter-connect-http.ts), so a
 * repeat is never run again. Null when the body is not JSON.
 */
export function jsonSaid(body: string): JsonSaid {
  try {
    const said = JSON.parse(body) as { problem?: unknown; done?: unknown } | null;
    if (typeof said !== "object" || said === null) return "done";
    return said.done === true || !said.problem ? "done" : "problem";
  } catch {
    return null;
  }
}

/**
 * How an answer settles its form's value: a redirect or a created answer that
 * said where (a path on the console) is kept; a 2xx JSON answer with no
 * `problem` (a React page's write, #7787) is done, with nowhere kept; a
 * created answer that said nowhere, a 5xx, or no answer at all is unknown;
 * any other answer is a refusal.
 */
export function outcomeOf(answered: { headersSent: boolean; status: number; location: string | null; json?: JsonSaid }): Outcome {
  if (!answered.headersSent) return "unknown";
  if ([201, 202, 303].includes(answered.status) && answered.location?.startsWith("/")) return { kept: answered.location };
  if (answered.status >= 200 && answered.status < 300 && answered.json === "done") return { kept: null };
  // A created answer that said nowhere made something it cannot send a repeat to, so a repeat is told to look, never run.
  if (answered.status === 201 || answered.status === 202) return "unknown";
  // A redirect off the console (the connect page's way back to Claude) wrote nothing a repeat could double.
  if (answered.status === 303) return "refused";
  return answered.status < 500 ? "refused" : "unknown";
}

/** Where a value stands for its person (#7787): still running, done, failed partway or given up on, or never received (or refused). */
export type OnceState = "pending" | "done" | "unknown" | "none";

/**
 * Reads a value's state without claiming it, for a press whose answer is slow or lost (`GET /once.json`). A value
 * pending past the same two minutes `claimOnce` gives up after reads `unknown`; a value of the wrong shape, or one
 * this person never sent, reads `none`.
 */
export async function onceState(db: Db, githubId: number, value: string, now: () => Date): Promise<OnceState> {
  if (!VALUE_SHAPE.test(value)) return "none";
  const { rows } = await db.query<{ state: "pending" | "done" | "unknown"; created_at: Date | string }>(
    "select state, created_at from console.form_once where github_id = $1 and value = $2",
    [githubId, value],
  );
  const row = rows[0];
  if (!row) return "none";
  if (row.state === "pending" && now().getTime() - new Date(row.created_at).getTime() > PENDING_GIVEN_UP_MS) return "unknown";
  return row.state;
}
