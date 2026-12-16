/**
 * New errors from Sentry (#6883): a Sentry issue in one of the Frapp
 * projects that is new or came back shows in the console by itself, as one
 * row of facts with a link to Sentry, and a person can file it as a GitHub
 * issue from that row in one press.
 *
 * How it arrives. The console reads Sentry's API with the token of an
 * internal integration (or an org auth token) on a timer: every minute when
 * Sentry has no webhook to send, every five minutes when it has. A webhook
 * from that integration is a hint and never the data: it names an issue,
 * and the console reads that issue from the API. So a delivery that comes
 * twice, late or never leaves the row as the API last said, the same shape
 * as the copy of GitHub (github-copy.ts). All reads run one after another
 * through one queue, so a later read is always the fresher one.
 *
 * What is kept is only `Facts`: id, short id, title, project, environment,
 * level, status, first and last seen, how many events and people, and the
 * link. Never an event, its stack, locals, breadcrumbs, request, user,
 * email or device. A test pins the table's columns.
 *
 * Nothing here writes to Sentry: no resolving, assigning or alert rules.
 */

import type { Db } from "./db.js";
import { dayIn } from "./day.js";
import type { Acts, Asker } from "./github-act.js";
import { signedByGithub } from "./github-app.js";

/** Sentry's organization, and the projects whose issues reach the console, each with the tracker's area. */
export const SENTRY_ORG = "frapp-live";
export const SENTRY_PROJECTS: Readonly<Record<string, string>> = { "frapp-api": "area:api", "frapp-web": "area:web", "frapp-mobile": "area:mobile" };
/** The environments members are in. Test Lab's robots file under `test-lab`, and Apple's review iPhones under `app-review`, and are never read, as Beta Watch does. */
export const SENTRY_ENVIRONMENTS = ["production", "staging"] as const;
/** Sentry's API, for the reader here and the test call in connections.ts. */
export const SENTRY_API = "https://sentry.io/api/0";
const API = SENTRY_API;

/** How often the console reads Sentry: every minute with no webhook, every five with one. */
export const READ_EVERY_MS = { webhook: 300_000, timer: 60_000 } as const;
/** How far back "New errors" on Health reaches. */
export const NEW_DAYS = 7;
/** Rows read again by themselves in one pass: to learn a stored row was resolved, or its environments. Bounds the requests a pass makes. */
const ONE_BY_ONE_MOST = 10;
/**
 * A stored unresolved row the list no longer names is read again by itself, to learn whether it
 * was resolved: one "New errors" shows at most every 15 minutes, an older one every six hours, so
 * its stored state is never so stale that coming back again would not count as back.
 */
const RECHECK_MS = { shown: 15 * 60_000, older: 6 * 3_600_000 } as const;
/** Issues named by deliveries waiting to be read. More than this are left to the next timed read. */
const WAITING_MOST = 50;
const TITLE_MOST = 300;
const READ_TIMEOUT_MS = 10_000;

/** The shape of Sentry's signature header: a hex HMAC-SHA256. Anything else is refused before a byte of the body is read. */
export const SENTRY_SIGNATURE = /^[0-9a-f]{64}$/;

/** Sentry's `Sentry-Hook-Signature`: the hex HMAC-SHA256 of the exact body bytes under the integration's client secret, compared in constant time. */
export function signedBySentry(secret: string, body: Buffer, signature: string | undefined): boolean {
  // The same HMAC and constant-time compare as GitHub's, which writes it with a `sha256=` before it.
  return signature !== undefined && SENTRY_SIGNATURE.test(signature) && signedByGithub(secret, body, `sha256=${signature}`);
}

/** What the console holds to reach Sentry. The token reads; the client secret, where there is a webhook, checks its deliveries. */
export interface SentrySecrets {
  apiToken: string;
  clientSecret: string | null;
}

/** The facts kept of one Sentry issue, and nothing else. */
export interface Facts {
  sentryId: string;
  shortId: string;
  title: string;
  project: string;
  level: string;
  status: string;
  substatus: string | null;
  firstSeen: Date;
  lastSeen: Date;
  events: number;
  users: number;
}

/** A stored row, as Health, the Hub and `list_errors` show it. */
export interface SentryError extends Facts {
  environment: string | null;
  webUrl: string;
  seenNewAt: Date;
  githubIssue: number | null;
}

/** The link to an issue in Sentry, made here from its id and never taken from a payload. */
export const webUrlOf = (sentryId: string) => `https://${SENTRY_ORG}.sentry.io/issues/${sentryId}/`;

const text = (value: unknown, most: number) => (typeof value === "string" ? value.slice(0, most) : null);
const date = (value: unknown) => {
  if (typeof value !== "string") return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at;
};
const whole = (value: unknown) => {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
};

/**
 * The facts of one issue as Sentry's API (or a webhook's `data.issue`)
 * gives it, or null for one that is not a Frapp project's or not whole.
 * Only the named fields are read; everything else in the answer is dropped here.
 */
export function factsOf(raw: unknown): Facts | null {
  if (typeof raw !== "object" || raw === null) return null;
  const issue = raw as Record<string, unknown>;
  const project = text((issue.project as Record<string, unknown> | undefined)?.slug, 60);
  const sentryId = text(issue.id, 20);
  const shortId = text(issue.shortId, 60);
  const title = text(issue.title, TITLE_MOST);
  const firstSeen = date(issue.firstSeen);
  const lastSeen = date(issue.lastSeen);
  const events = whole(issue.count);
  const users = whole(issue.userCount);
  if (!project || !Object.hasOwn(SENTRY_PROJECTS, project)) return null;
  if (!sentryId || !/^[0-9]{1,20}$/.test(sentryId) || !shortId || !/^[A-Za-z0-9-]{1,60}$/.test(shortId) || title === null || !firstSeen || !lastSeen || events === null || users === null) return null;
  return {
    sentryId,
    shortId,
    title,
    project,
    level: text(issue.level, 20) ?? "error",
    status: text(issue.status, 20) ?? "unresolved",
    substatus: text(issue.substatus, 40),
    firstSeen,
    lastSeen,
    events,
    users,
  };
}

/** Thrown for an answer from Sentry that was not a success. Its message names the status and never the token. */
export class SentryRefused extends Error {
  constructor(readonly status: number) {
    super(refusalWords("Sentry", status));
  }
}

/** How a provider's refusal reads on Health, by its status: the same words for Sentry here and for speed data (speed.ts). */
export function refusalWords(provider: string, status: number): string {
  return status === 401 || status === 403 ? `${provider} refused the token (HTTP ${status}).` : status === 429 ? `${provider}'s rate limit is used up (HTTP 429).` : `${provider} answered HTTP ${status}.`;
}

/**
 * One read of Sentry's API with a token: the reader here and the agents' read tools (tools-reads.ts) both go through
 * it. Only Sentry's own host is called, and a refusal names its status, never the token. The read tools refuse a
 * redirect; the reader follows one as it always has (Sentry may answer a merged issue's old id with one).
 */
export async function sentryGet<T>(fetchImpl: typeof fetch, token: string, path: string, signal: AbortSignal, redirect: RequestRedirect = "follow"): Promise<T> {
  const response = await fetchImpl(`${API}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, redirect, signal });
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new SentryRefused(response.status);
  }
  return (await response.json()) as T;
}

/** When a stored row is back: unresolved again after resolved or ignored, or newly regressed or escalating. */
const CAME_BACK = `((e.status <> 'unresolved' and excluded.status = 'unresolved')
  or (excluded.substatus in ('regressed', 'escalating') and e.substatus is distinct from excluded.substatus))`;

/**
 * Stores what the API said of one issue. A row is new (`seen_new_at`) when
 * it is first stored, from Sentry's own first-seen time so an old issue the
 * console only now meets is not news; and again when it comes back: a row
 * that was resolved or ignored and is unresolved again, or one Sentry now
 * calls regressed. True when the row is new or changed.
 */
export async function storeFacts(db: Db, facts: Facts, now: Date): Promise<boolean> {
  const regressed = facts.substatus === "regressed" || facts.substatus === "escalating";
  const { rows } = await db.query<{ sentry_id: string }>(
    `insert into console.sentry_errors as e
       (sentry_id, short_id, title, project, level, status, substatus, first_seen, last_seen, events, users, web_url, seen_new_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     on conflict (sentry_id) do update set
       short_id = excluded.short_id, title = excluded.title, project = excluded.project, level = excluded.level,
       status = excluded.status, substatus = excluded.substatus, first_seen = excluded.first_seen, last_seen = excluded.last_seen,
       events = excluded.events, users = excluded.users, updated_at = excluded.updated_at,
       seen_new_at = case when ${CAME_BACK} then $14 else e.seen_new_at end,
       -- Back again, an issue that was closed no longer holds it: it waits on a person, and filing it files anew.
       github_issue = case
         when ${CAME_BACK} and exists (select 1 from console.github_items g where g.number = e.github_issue and g.state = 'closed') then null
         else e.github_issue end
     where (e.short_id, e.title, e.level, e.status, e.substatus, e.first_seen, e.last_seen, e.events, e.users)
       is distinct from (excluded.short_id, excluded.title, excluded.level, excluded.status, excluded.substatus, excluded.first_seen, excluded.last_seen, excluded.events, excluded.users)
     returning sentry_id`,
    [
      facts.sentryId,
      facts.shortId,
      facts.title,
      facts.project,
      facts.level,
      facts.status,
      facts.substatus,
      facts.firstSeen,
      facts.lastSeen,
      facts.events,
      facts.users,
      webUrlOf(facts.sentryId),
      regressed ? now : facts.firstSeen,
      now,
    ],
  );
  return rows.length > 0;
}

interface Row {
  sentry_id: string;
  short_id: string;
  title: string;
  project: string;
  environment: string | null;
  level: string;
  status: string;
  substatus: string | null;
  first_seen: Date | string;
  last_seen: Date | string;
  events: string | number;
  users: string | number;
  web_url: string;
  seen_new_at: Date | string;
  github_issue: number | null;
}

const rowOf = (row: Row): SentryError => ({
  sentryId: row.sentry_id,
  shortId: row.short_id,
  title: row.title,
  project: row.project,
  environment: row.environment,
  level: row.level,
  status: row.status,
  substatus: row.substatus,
  firstSeen: new Date(row.first_seen),
  lastSeen: new Date(row.last_seen),
  events: Number(row.events),
  users: Number(row.users),
  webUrl: row.web_url,
  seenNewAt: new Date(row.seen_new_at),
  githubIssue: row.github_issue,
});

const COLUMNS = "sentry_id, short_id, title, project, environment, level, status, substatus, first_seen, last_seen, events, users, web_url, seen_new_at, github_issue";

/**
 * Left out of "New errors": a sign-in the person declined at Google or Apple.
 * The provider returns with a bare `error=access_denied` (a spent or expired
 * link carries its own `error_code`, which wins: `apps/web/app/auth/*`), and
 * the apps send it on purpose as an `AuthRefusal` at `info` so Sentry counts
 * it (`packages/observability/src/auth-failures.ts`). Nothing is broken and
 * nothing is to be filed (#7807). Every other refusal still shows, a
 * `bad_code_verifier` run of broken links above all, and so does every
 * `AuthFailure`.
 */
const NOT_A_REFUSAL = "not (level = 'info' and title ~ '^AuthRefusal: [a-z_]+ refused \\(access_denied\\)$')";

/** Unresolved errors that were new or came back in the last `NEW_DAYS`, newest first, refusals left out: Health's "New errors" and `list_errors`. */
export async function newErrors(db: Db, now: Date, most = 100): Promise<{ total: number; rows: SentryError[] }> {
  const since = new Date(now.getTime() - NEW_DAYS * 86_400_000);
  const [{ rows }, counted] = await Promise.all([
    db.query<Row>(`select ${COLUMNS} from console.sentry_errors where status = 'unresolved' and seen_new_at >= $1 and ${NOT_A_REFUSAL} order by seen_new_at desc, sentry_id desc limit $2`, [since, most]),
    db.query<{ n: string | number }>(`select count(*) as n from console.sentry_errors where status = 'unresolved' and seen_new_at >= $1 and ${NOT_A_REFUSAL}`, [since]),
  ]);
  return { total: Number(counted.rows[0]?.n ?? 0), rows: rows.map(rowOf) };
}

/** Errors new today, in the owner's time zone, that no GitHub issue holds yet: what waits on the owner (home.ts), shown on Health. */
export async function newTodayUnfiled(db: Db, now: Date): Promise<SentryError[]> {
  // Two days back covers today in any zone; the day itself is decided below in the owner's.
  const { rows } = await db.query<Row>(
    `select ${COLUMNS} from console.sentry_errors where status = 'unresolved' and github_issue is null and seen_new_at >= $1 and ${NOT_A_REFUSAL} order by seen_new_at desc, sentry_id desc`,
    [new Date(now.getTime() - 2 * 86_400_000)],
  );
  const today = dayIn(now);
  return rows.map(rowOf).filter((error) => dayIn(error.seenNewAt) === today);
}

export async function errorOf(db: Db, sentryId: string): Promise<SentryError | null> {
  if (!/^[0-9]{1,20}$/.test(sentryId)) return null;
  const { rows } = await db.query<Row>(`select ${COLUMNS} from console.sentry_errors where sentry_id = $1`, [sentryId]);
  return rows[0] ? rowOf(rows[0]) : null;
}

/** Where the reading of Sentry stands, for Health. */
export interface SentryState {
  lastReadAt: Date | null;
  lastDeliveryAt: Date | null;
  lastError: string | null;
  lastErrorAt: Date | null;
}

export async function sentryState(db: Db): Promise<SentryState> {
  const { rows } = await db.query<{ last_read_at: Date | null; last_delivery_at: Date | null; last_error: string | null; last_error_at: Date | null }>(
    "select last_read_at, last_delivery_at, last_error, last_error_at from console.sentry_sync",
  );
  const row = rows[0];
  const at = (value: Date | string | null | undefined) => (value ? new Date(value) : null);
  return { lastReadAt: at(row?.last_read_at), lastDeliveryAt: at(row?.last_delivery_at), lastError: row?.last_error ?? null, lastErrorAt: at(row?.last_error_at) };
}

/** The console's reader of Sentry, once its token is stored. */
export interface Sentry {
  /** True where a webhook's client secret is stored, so deliveries are taken. */
  readonly clientSecret: string | null;
  /** Reads the new and returned issues now, and the stored ones that may have changed. True when something stored changed. */
  refresh(): Promise<boolean>;
  /** Reads Sentry when a timed read is due: every minute without a webhook, every five with one. */
  tick(): Promise<void>;
  /**
   * A signed delivery. Only the `issue` resource of a Frapp project is
   * taken: it names an issue to read again, behind the answer. Never awaits
   * a read, so the route answers inside Sentry's one second.
   */
  deliver(resource: string, payload: unknown): { taken: boolean };
  /** Resolves when every read asked for so far has run: for tests. */
  settled(): Promise<void>;
}

export function createSentry({
  db,
  secrets,
  fetchImpl = fetch,
  now = () => new Date(),
  changed = () => {},
  log = () => {},
}: {
  db: Db;
  secrets: SentrySecrets;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  /** Told after a read stored a change, so open pages redraw. */
  changed?: () => void;
  log?: (line: string) => void;
}): Sentry {
  const get = <T>(path: string): Promise<T> => sentryGet<T>(fetchImpl, secrets.apiToken, path, AbortSignal.timeout(READ_TIMEOUT_MS));
  const issuePath = (sentryId: string) => `/organizations/${SENTRY_ORG}/issues/${encodeURIComponent(sentryId)}/`;

  /** The environments an issue was seen in, of the ones members are in, as Sentry's environment tag lists them. */
  const environmentsOf = async (sentryId: string): Promise<string | null> => {
    const tag = await get<{ topValues?: { value?: unknown }[] }>(`${issuePath(sentryId)}tags/environment/`);
    const seen = new Set((tag.topValues ?? []).map((one) => one.value));
    const ours = SENTRY_ENVIRONMENTS.filter((name) => seen.has(name));
    return ours.length ? ours.join(", ") : null;
  };
  const storeEnvironments = async (sentryId: string) => {
    const environment = await environmentsOf(sentryId);
    if (environment === null) return false;
    const { rows } = await db.query("update console.sentry_errors set environment = $2 where sentry_id = $1 and environment is distinct from $2 returning 1", [sentryId, environment]);
    return rows.length > 0;
  };

  /** Reads one issue from the API and stores it. A 404 is an issue deleted in Sentry: its row goes. */
  const forget = async (sentryId: string) => (await db.query("delete from console.sentry_errors where sentry_id = $1 returning 1", [sentryId])).rows.length > 0;
  /**
   * Reads one issue from the API and stores it, its counts scoped to the members' environments as
   * the list's are. One seen in neither (Test Lab's robots, a local run) is not kept, which is what
   * keeps a webhook from letting in what the list leaves out. A 404 is an issue deleted in Sentry.
   */
  const readOne = async (sentryId: string): Promise<boolean> => {
    let raw: unknown;
    let environment: string | null;
    try {
      const scope = new URLSearchParams();
      for (const name of SENTRY_ENVIRONMENTS) scope.append("environment", name);
      raw = await get<unknown>(`${issuePath(sentryId)}?${scope.toString()}`);
      environment = await environmentsOf(sentryId);
    } catch (error) {
      if (error instanceof SentryRefused && error.status === 404) return forget(sentryId);
      throw error;
    }
    const facts = factsOf(raw);
    if (!facts) return false;
    if (environment === null) return forget(sentryId);
    let stored = await storeFacts(db, facts, now());
    // Read now, changed or not: the timed read leaves it alone for a while.
    if (!stored) await db.query("update console.sentry_errors set updated_at = $2 where sentry_id = $1", [sentryId, now()]);
    const { rows } = await db.query("update console.sentry_errors set environment = $2 where sentry_id = $1 and environment is distinct from $2 returning 1", [sentryId, environment]);
    stored = rows.length > 0 || stored;
    return (await linkNamed(db, sentryId)) || stored;
  };

  const noted = async (error: unknown) => {
    const reason = (error instanceof SentryRefused ? error.message : "Sentry did not answer.").slice(0, 300);
    log(JSON.stringify({ event: "sentry_read_failed", reason: error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300) }));
    await db.query("update console.sentry_sync set last_error = $1, last_error_at = $2", [reason, now()]).catch(() => {});
  };

  /** The timed read: the issues new or back in the last day, then the stored ones the list did not name, one by one. */
  const readAll = async (): Promise<boolean> => {
    const query = new URLSearchParams({ query: "is:unresolved lastSeen:-24h", project: "-1", sort: "new", limit: "100", statsPeriod: "14d" });
    for (const environment of SENTRY_ENVIRONMENTS) query.append("environment", environment);
    const listed = await get<unknown[]>(`/organizations/${SENTRY_ORG}/issues/?${query.toString()}`);
    if (!Array.isArray(listed)) throw new Error("Sentry's list of issues was not a list.");
    let stored = false;
    const facts = listed.flatMap((raw) => factsOf(raw) ?? []);
    const named = new Set(facts.map((one) => one.sentryId));
    // One read of what is already stored, so an unchanged issue costs no write: most minutes, nothing changed.
    const { rows: kept } = await db.query<{ key: string }>(
      "select concat_ws('|', sentry_id, short_id, title, level, status, substatus, extract(epoch from first_seen)::bigint, extract(epoch from last_seen)::bigint, events, users) as key from console.sentry_errors where sentry_id = any($1::text[])",
      [[...named]],
    );
    const same = new Set(kept.map((row) => row.key));
    const keyOf = (one: Facts) =>
      [one.sentryId, one.shortId, one.title, one.level, one.status, one.substatus ?? undefined, Math.floor(one.firstSeen.getTime() / 1000), Math.floor(one.lastSeen.getTime() / 1000), one.events, one.users]
        .filter((part) => part !== undefined)
        .join("|");
    for (const one of facts) if (!same.has(keyOf(one))) stored = (await storeFacts(db, one, now())) || stored;
    // A row the list no longer names may have been resolved or ignored; a row with no environment has not been asked yet.
    const since = new Date(now().getTime() - NEW_DAYS * 86_400_000).getTime();
    const { rows } = await db.query<{ sentry_id: string; environment: string | null; updated_at: Date | string; seen_new_at: Date | string; github_issue: number | null; listed: boolean }>(
      `select sentry_id, environment, updated_at, seen_new_at, github_issue, ${NOT_A_REFUSAL} as listed from console.sentry_errors where status = 'unresolved' order by updated_at asc limit 500`,
    );
    let asked = 0;
    for (const row of rows) {
      // Shown on New errors: new or back this week, and not a declined sign-in it leaves out.
      const shown = row.listed && new Date(row.seen_new_at).getTime() >= since;
      if (!named.has(row.sentry_id)) {
        if (asked >= ONE_BY_ONE_MOST) continue;
        if (now().getTime() - new Date(row.updated_at).getTime() < (shown ? RECHECK_MS.shown : RECHECK_MS.older)) continue;
        asked += 1;
        stored = (await readOne(row.sentry_id)) || stored;
        continue;
      }
      if (row.environment === null && asked < ONE_BY_ONE_MOST) {
        asked += 1;
        stored = (await storeEnvironments(row.sentry_id)) || stored;
      }
      // Filed by Beta Watch or by hand since: the row says so, and waits on nobody.
      if (shown && row.github_issue === null) stored = (await linkNamed(db, row.sentry_id)) || stored;
    }
    await db.query("update console.sentry_sync set last_read_at = $1, last_error = null, last_error_at = null", [now()]);
    return stored;
  };

  // One queue: deliveries name issues, a timed read reads them all, and only one read runs at a time.
  const waiting = new Set<string>();
  let whole = false;
  let running: Promise<boolean> | null = null;
  let lastWholeAt = -Infinity;
  const drain = async (): Promise<boolean> => {
    let stored = false;
    while (whole || waiting.size) {
      try {
        if (whole) {
          whole = false;
          lastWholeAt = now().getTime();
          stored = (await readAll()) || stored;
          continue;
        }
        const [next] = waiting;
        waiting.delete(next as string);
        stored = (await readOne(next as string)) || stored;
      } catch (error) {
        await noted(error);
      }
    }
    if (stored) changed();
    return stored;
  };
  const run = (): Promise<boolean> => {
    if (!running) running = drain().finally(() => (running = null));
    return running;
  };

  return {
    clientSecret: secrets.clientSecret,
    async refresh() {
      whole = true;
      // A read already running finishes its own work first; this one waits behind it.
      if (running) await running;
      return run();
    },
    async tick() {
      const every = secrets.clientSecret ? READ_EVERY_MS.webhook : READ_EVERY_MS.timer;
      if (now().getTime() - lastWholeAt < every - 5_000) return;
      whole = true;
      await run();
    },
    deliver(resource, payload) {
      if (resource !== "issue") return { taken: false };
      const issue = (payload as { data?: { issue?: { id?: unknown; project?: { slug?: unknown } } } } | null)?.data?.issue;
      const id = typeof issue?.id === "string" || typeof issue?.id === "number" ? String(issue.id) : "";
      const project = issue?.project?.slug;
      if (!/^[0-9]{1,20}$/.test(id) || typeof project !== "string" || !Object.hasOwn(SENTRY_PROJECTS, project)) return { taken: false };
      // The moment is noted for Health behind the answer, with the read.
      void db.query("update console.sentry_sync set last_delivery_at = $1", [now()]).catch(() => {});
      if (waiting.size >= WAITING_MOST && !waiting.has(id)) return { taken: false };
      waiting.add(id);
      void run();
      return { taken: true };
    },
    async settled() {
      while (running) await running;
    },
  };
}

// ── Filing ────────────────────────────────────────────────────────────────────

/**
 * An error's title with the shapes that could be a member's taken out, for
 * the public repository: an email, an IP address, a long id, a long number.
 * Sentry's title is an exception's message, and a message can carry what a
 * member typed.
 */
export const scrubbed = (title: string) =>
  title
    .replace(/[^\s@<>()[\]"']+@[^\s@<>()[\]"']+\.[A-Za-z]{2,}/g, "[email]")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[ip]")
    // IPv6, written out whole or with "::" (and at least one group, so a bare "::" stays).
    .replace(/(?<![0-9A-Za-z:])(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?![0-9A-Za-z:])/gi, "[ip]")
    .replace(/(?<![0-9A-Za-z:])(?=[0-9a-f:]*[0-9a-f])(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?::(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?(?![0-9A-Za-z:])/gi, "[ip]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[id]")
    .replace(/\b[0-9a-f]{24,}\b/gi, "[id]")
    .replace(/\d{6,}/g, "[number]");

const utc = (at: Date) => `${at.toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** The issue a press files: the facts, the brief, and Beta Watch's marker, so its "search for the marker first" finds it. */
export function briefOf(error: SentryError): { title: string; text: string } {
  const title = `Sentry ${error.shortId}: ${scrubbed(error.title)}`.replace(/\s+/g, " ").slice(0, 256);
  const text = [
    `New error from Sentry, filed from the console's "New errors" by a person's press.`,
    "",
    "| | |",
    "| --- | --- |",
    `| Sentry issue | [${error.shortId}](${error.webUrl}) |`,
    `| Project | \`${error.project}\` |`,
    `| Environment | ${error.environment ?? "not read yet"} |`,
    `| Level | ${error.level} |`,
    `| First seen | ${utc(error.firstSeen)} |`,
    `| Last seen | ${utc(error.lastSeen)} |`,
    `| Events, people | ${error.events}, ${error.users} |`,
    "",
    "## Agent brief",
    "",
    `1. **Read it in Sentry first**, through the Frapp console's tools with issue short id \`${error.shortId}\` (no Sentry connector needed): \`sentry_error\` for the stack, release, environment and counts, \`sentry_event\` for the breadcrumbs (screens, taps, network calls) and the device, OS and app version, \`sentry_events\` for its other events. If the session has no console tools, use a Sentry connector if it has one; with neither, say so in the plan and stop. Do not guess from the title.`,
    "2. **Find the cause** in the code the top in-app frame points to. Search the tracker for the same symptom before assuming it is new.",
    "3. **The plan says:** the cause with the lines of code, who it stops and on which platform, the fix, and how it will be proven. If the real fix is a provider setting or a credential, that is the owner's by hand: say exactly which, never a value.",
    "4. Re-rate the priority in the plan from what Sentry shows.",
    "",
    "Public repo: no member names, emails or ids from the Sentry events in the issue, the plan, the code or the tests.",
    "",
    `\`agent-suggestion: v1 fp=beta-watch/sentry/${error.shortId}\``,
  ].join("\n");
  return { title, text };
}

/**
 * An issue the GitHub copy holds whose title or body names `shortId` as a whole word: an open one
 * first, else one closed since the error was last new (it already answered this time). One closed
 * before the error came back does not hold it: that error is filed anew.
 */
export async function issueNaming(db: Db, shortId: string, newAt: Date): Promise<number | null> {
  if (!/^[A-Za-z0-9-]{1,60}$/.test(shortId)) return null;
  const word = `(^|[^A-Za-z0-9-])${shortId}($|[^A-Za-z0-9-])`;
  const { rows } = await db.query<{ number: number }>(
    "select number from console.github_items where not is_pull and (title ~* $1 or coalesce(body, '') ~* $1) and (state = 'open' or closed_at >= $2) order by (state = 'open') desc, number desc limit 1",
    [word, newAt],
  );
  return rows[0]?.number ?? null;
}

/** Records the issue that names an unlinked error, when the copy holds one. True when it did. */
export async function linkNamed(db: Db, sentryId: string): Promise<boolean> {
  const error = await errorOf(db, sentryId);
  if (!error || error.githubIssue !== null) return false;
  const named = await issueNaming(db, error.shortId, error.seenNewAt);
  if (named === null) return false;
  const { rows } = await db.query("update console.sentry_errors set github_issue = $2 where sentry_id = $1 and github_issue is null returning 1", [sentryId, named]);
  return rows.length > 0;
}

/** Thrown when a press names no error the console holds. */
export class NoSuchError extends Error {}

const beingFiled = new Map<string, Promise<{ number: number; filed: boolean }>>();

/**
 * "File and plan it": the GitHub issue that holds this error, filed only
 * when none does. One already linked is that one; else one the copy holds
 * that names the short id (filed by Beta Watch or by hand) is linked; else
 * one is filed, in triage with no priority, with the error's area. Two
 * presses at once share the first one's answer.
 */
export function fileError(db: Db, acts: Acts, asker: Asker, sentryId: string): Promise<{ number: number; filed: boolean }> {
  const first = beingFiled.get(sentryId);
  if (first) return first.then((answer) => ({ ...answer, filed: false }));
  const filing = (async () => {
    const error = await errorOf(db, sentryId);
    if (!error) throw new NoSuchError("The console holds no such error.");
    if (error.githubIssue !== null) return { number: error.githubIssue, filed: false };
    const named = await issueNaming(db, error.shortId, error.seenNewAt);
    if (named !== null) {
      await db.query("update console.sentry_errors set github_issue = $2 where sentry_id = $1 and github_issue is null", [sentryId, named]);
      return { number: named, filed: false };
    }
    const brief = briefOf(error);
    const { number } = await acts.createIssue(asker, { title: brief.title, text: brief.text, priority: null, triage: true, area: SENTRY_PROJECTS[error.project] ?? null, kind: "bug", epic: null });
    await db.query("update console.sentry_errors set github_issue = $2 where sentry_id = $1", [sentryId, number]);
    return { number, filed: true };
  })().finally(() => beingFiled.delete(sentryId));
  beingFiled.set(sentryId, filing);
  return filing;
}
