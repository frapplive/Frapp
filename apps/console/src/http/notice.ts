/**
 * The one line that says how a write ended (#7027): "Released #6720",
 * "Comment added", or a refusal with its reason. Every form a person sends
 * from a console page ends in it, except signing out (which lands on the
 * sign-in page) and the connect page's answer (which goes back to Claude).
 *
 * A write that worked redirects with a short code (`?done=released`) and at
 * most a few numbers (`&n=6720`, `&start=14`); the page frame draws the line
 * from those (`shell` in pages.ts), looking the numbers up. Nothing written
 * in the address is ever printed: an unknown code draws nothing, and a
 * number draws only what the console itself holds for it. The script takes
 * the code out of the address once the line is drawn (script.ts), so a
 * reload or a shared link does not say it again.
 *
 * A write that was refused draws its page again with the line in the bad
 * state and the reason (`failed`), with what was typed still in the form.
 *
 * The same form received a second time (once.ts) is sent where the first
 * went, with `again=1`, and the line says it was already done.
 */

import type { Db } from "../db.js";
import { fixingPhrase, isFixJob } from "../facts.js";
import { PLACE } from "../plan-standing.js";
import { QUEUE_PATH } from "../../web/routes.js";

interface Words {
  /** What the line says, with `#N` where the issue's number goes and `{start}` where a start's words go. */
  done: string;
  /** Said instead when the same form was received again, or the thing was already in that state. */
  again: string;
}

/**
 * Every code a redirect may carry, and its words. notice.spec.ts holds each
 * POST route a person can press to one of these.
 */
export const NOTICES = {
  filed: { done: "Filed #N", again: "Already filed as #N" },
  error_filed: { done: "Filed #N for the error", again: "The error is already filed as #N" },
  commented: { done: "Comment added to #N", again: "Comment already added to #N" },
  priority_set: { done: "Priority set on #N", again: "Priority already set on #N" },
  to_backlog: { done: "Moved #N to the Backlog", again: "#N is already in the Backlog" },
  closed: { done: "Closed #N", again: "#N is already closed" },
  reopened: { done: "Reopened #N", again: "#N is already open" },
  started: { done: "Started {start}", again: "Already started {start}" },
  fix_started: { done: "{start}", again: "Already {start}" },
  investigate_started: { done: "{start}", again: "Already {start}" },
  queued: { done: "Waiting in line for a free slot on #N", again: "Already waiting in line on #N" },
  // A yes to a plan (#7187): where its build is in the start queue, and that it was there already when the yes was a second one.
  in_line: { done: "In line, {place}", again: "Build already in line, {place}" },
  queue_cancelled: { done: "Taken out of the line", again: "Already out of the line" },
  test_started: { done: "Test agent started in {account}", again: "Test agent already started in {account}" },
  test_failed: { done: "The test agent did not start in {account}. Its row says why.", again: "The test agent did not start in {account}. Its row says why." },
  address_stored: { done: "Start address stored", again: "Start address already stored" },
  address_removed: { done: "Start address removed", again: "Start address already removed" },
  limit_marked: { done: "Marked at its limit", again: "Already marked at its limit" },
  limit_cleared: { done: "Limit cleared", again: "Limit already cleared" },
  answered: { done: "Answer sent", again: "Already answered" },
  released: { done: "Released #N", again: "#N was already released" },
  parked: { done: "Parked #N", again: "#N is already parked" },
  granted: { done: "Marked granted", again: "Already marked granted" },
  message_sent: { done: "Message sent", again: "Message already sent" },
  lesson_added: { done: "Lesson added", again: "Lesson already added" },
  lesson_saved: { done: "Lesson saved", again: "Lesson already saved" },
  lesson_retired: { done: "Lesson retired", again: "Lesson already retired" },
  lesson_back: { done: "Lesson brought back", again: "Lesson already brought back" },
  lesson_moved: { done: "Marked as moved into the repo", again: "Already marked as moved" },
  lesson_not_moved: { done: "Marked as not moved", again: "Already marked as not moved" },
  settings_saved: { done: "Settings saved", again: "Settings already saved" },
  connection_ended: { done: "Connection ended", again: "Connection already ended" },
  provider_connected: { done: "Key tested and kept", again: "Key already tested and kept" },
  provider_disconnected: { done: "Key removed", again: "Key already removed" },
} as const satisfies Record<string, Words>;

export type NoticeCode = keyof typeof NOTICES;

const isCode = (value: string | null): value is NoticeCode => value !== null && Object.hasOwn(NOTICES, value);

/** The numbers a redirect may carry beside its code. */
export interface NoticeIds {
  /** An issue or pull request. */
  n?: number;
  /** A start (agent_starts.id). */
  start?: number;
  /** A row of the start queue (agent_queue.id). */
  row?: number;
}

/** What the frame draws: a symbol, the words, and the thing it was done to as a link. */
export interface Notice {
  kind: "ok" | "bad";
  words: string;
  link?: { href: string; text: string };
}

/** The address params this file owns, which the script takes off the address once the line is drawn. */
export const NOTICE_PARAMS = ["done", "n", "start", "row", "again"] as const;

/**
 * `location` with the code and its numbers added, keeping its own query and
 * its `#` part: `/issues/12#comments` becomes `/issues/12?done=commented&n=12#comments`.
 */
export function done(location: string, code: NoticeCode, ids: NoticeIds = {}): string {
  const hashAt = location.indexOf("#");
  const path = hashAt === -1 ? location : location.slice(0, hashAt);
  const hash = hashAt === -1 ? "" : location.slice(hashAt);
  const url = new URL(path, "http://console");
  for (const name of NOTICE_PARAMS) url.searchParams.delete(name);
  url.searchParams.set("done", code);
  if (ids.n !== undefined) url.searchParams.set("n", String(ids.n));
  if (ids.start !== undefined) url.searchParams.set("start", String(ids.start));
  if (ids.row !== undefined) url.searchParams.set("row", String(ids.row));
  return url.pathname + url.search + hash;
}

/** The same location, marked as the answer to a form received a second time. */
export function again(location: string): string {
  const hashAt = location.indexOf("#");
  const path = hashAt === -1 ? location : location.slice(0, hashAt);
  const url = new URL(path, "http://console");
  // A location the first post left with no code still says something: the form was already sent.
  if (!url.searchParams.has("done")) return location;
  url.searchParams.set("again", "1");
  return url.pathname + url.search + (hashAt === -1 ? "" : location.slice(hashAt));
}

/** A build a card's yes started is named here (a plan or a build started from an issue's page lands on its row of the Queue with no line, #7179); a fix says its own job. */
const KIND_WORD: Record<string, string> = { plan: "a plan agent", build: "a build agent", test: "a test agent", answer: "an answer", investigate: "investigating" };

const numberOf = (value: string | null) => (value !== null && /^\d{1,12}$/.test(value) ? Number(value) : null);

/** A refusal's line, for a page drawn again after a write was refused. */
export const failed = (words: string): Notice => ({ kind: "bad", words });

/** The viewer a page is drawn for, carrying what was not done, if anything, as the frame's notice line. */
export const refusedFor = <V extends object>(viewer: V, problem: string | null | undefined): V & { notice?: Notice } => (problem ? { ...viewer, notice: failed(problem) } : viewer);

/**
 * The line an address asks for, or null. Numbers are looked up in the
 * console's own tables; one it does not know leaves its part of the words out.
 */
export async function noticeOf(db: Db, params: URLSearchParams): Promise<Notice | null> {
  const code = params.get("done");
  if (!isCode(code)) return null;
  const words: Words = NOTICES[code];
  let text: string = params.get("again") === "1" ? words.again : words.done;
  const n = numberOf(params.get("n"));
  let link: Notice["link"];
  if (text.includes("#N")) {
    const { rows } = n === null ? { rows: [] } : await db.query<{ isPull: boolean }>('select is_pull as "isPull" from console.github_items where number = $1', [n]);
    const item = rows[0];
    if (n === null) text = text.replace(/ ?#N/, "");
    else {
      text = text.replace("#N", `#${n}`);
      if (item) link = { href: `/${item.isPull ? "pulls" : "issues"}/${n}`, text: `#${n}` };
    }
  }
  if (text.includes("{start}") || text.includes("{account}")) {
    const id = numberOf(params.get("start"));
    const { rows } =
      id === null ? { rows: [] } : await db.query<{ kind: string; issue: number | null; label: string; job: string | null }>("select kind, issue, account_label as label, job from console.agent_starts where id = $1", [id]);
    const row = rows[0];
    const account = row?.label ?? "the account";
    // A fix on a pull request (#7052) says what it is doing: "Fixing conflicts on #7046 in Frapp Devs Admin".
    const fixing = row?.kind === "chore" && isFixJob(row.job) ? fixingPhrase(row.job) : null;
    // An investigation (#7059) reads "Investigating #2106 in Frapp Devs Admin": the issue is what it investigates, not where it is on.
    const on = row?.kind === "investigate" ? " " : " on ";
    const startWords = row ? `${fixing ?? KIND_WORD[row.kind] ?? "an agent"}${row.issue !== null ? `${on}#${row.issue}` : ""} in ${row.label}` : "an agent";
    text = text.replace("{start}", startWords).replace("{account}", account).replace(/^./, (first) => first.toUpperCase());
    if (row?.issue != null) link = { href: `/${row.kind === "chore" ? "pulls" : "issues"}/${row.issue}`, text: `#${row.issue}` };
  }
  if (text.includes("{place}")) {
    const id = numberOf(params.get("row"));
    // The row's place among those the runner will start, as the queue counts it (queue.ts); a row that has left the line has none.
    const { rows } =
      id === null
        ? { rows: [] }
        : await db.query<{ state: string; place: string | number | null }>(
            `select q.state, ${PLACE} as place from console.agent_queue q where q.id = $1`,
            [id],
          );
    const row = rows[0];
    const place = row && row.place !== null && (row.state === "waiting" || row.state === "starting") ? `number ${Math.max(1, Number(row.place))}` : null;
    text = place ? text.replace("{place}", place) : text.replace(", {place}", "");
    // The line itself is the Queue page, which marks the row it is sent to (#7179).
    if (place && id !== null) link = { href: `${QUEUE_PATH}?row=${id}`, text: place };
  }
  return { kind: code === "test_failed" ? "bad" : "ok", words: text, ...(link ? { link } : {}) };
}
