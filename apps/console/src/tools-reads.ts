/**
 * The read tools (#7762): what an agent would otherwise need a connector or a blocked host for, read through the
 * console with the keys it already keeps (connections.ts), so agents read concrete facts instead of guessing.
 *
 * - `sentry_error`: one Sentry issue and the stack of its latest event.
 * - `sentry_usage`: how many errors, spans, transactions or replays Sentry took, per project and day.
 * - `analytics_query`: PostHog event counts by day and one allowed property.
 * - `console_records`: the console's own audit log, meter readings, starts, and its slowest queries.
 *
 * Each only reads, and each is held to tool-kit.ts `BOUNDS` (5 seconds, 200 rows, 20 calls a minute per session).
 * What is copied from an answer is named field by field, never passed through: a Sentry event's user, request,
 * breadcrumbs, contexts, frame variables and source lines, and PostHog's people and distinct ids, never reach an
 * agent. Text a person or a program wrote passes secret-shapes.ts on the way out. A key is used here and never
 * answered. The owner can switch a family off for one person (tool-switches.ts).
 */

import { NotValid } from "./github-act.js";
import type { ReadFamily } from "./tool-switches.js";
import { withoutSecretShapes } from "./secret-shapes.js";
import { refusalWords, scrubbed, SENTRY_ORG, SENTRY_PROJECTS, SentryRefused, sentryGet, webUrlOf } from "./sentry.js";
import { BOUNDS, boundedQuery, capped, ReadRefused, tool, type Tool, type ToolContext } from "./tool-kit.js";

// ── What every read shares ───────────────────────────────────────────────────

const HIDDEN = "[hidden]";
/** A text from a provider or the console's records: one bounded line, with anything shaped like a secret blanked. */
const said = (value: unknown, most = 300): string | null => (typeof value === "string" ? withoutSecretShapes(value.replace(/\s+/g, " ").trim(), HIDDEN).slice(0, most) : null);
/** `said`, with what a member may have typed taken out first (sentry.ts `scrubbed`). */
const scrubbedText = (value: unknown, most: number) => (typeof value === "string" ? said(scrubbed(value), most) : null);
const whole = (value: unknown): number | null => {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? Math.round(n) : null;
};
const record = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const NOT_CONNECTED = (provider: string) => `${provider} is not connected to the console. The owner connects it on Health › Connect. Nothing was read.`;

/** The signal a bounded call runs with; a fresh one only where a tool runs outside `tool` (never, today). */
const signalOf = (context: ToolContext) => context.signal ?? AbortSignal.timeout(5_000);

/** A provider's refusal, said to the agent with what to ask for. */
function refused(provider: string, status: number, scope: string): ReadRefused {
  const words = refusalWords(provider, status);
  return new ReadRefused(status === 401 || status === 403 ? `${words} The kept key lacks what this read needs (${scope}); the owner gives it on Health › Connect. Nothing was read.` : `${words} Nothing was read.`, `${provider.toLowerCase()}_${status}`);
}

/** A failed provider call that was not a refusal: no answer, or a redirect the console would not follow. */
const unreachable = (provider: string, error: unknown): ReadRefused =>
  error instanceof ReadRefused ? error : new ReadRefused(`${provider} could not be reached: no answer, or a redirect the console refused to follow. Nothing was read.`, `${provider.toLowerCase()}_unreachable`);

const DAYS = { type: "integer", description: "How many days back, from 1 (today and yesterday, in UTC) to 30.", min: 1, max: 30 } as const;

// ── Sentry ───────────────────────────────────────────────────────────────────

/** What the read tools need of Sentry's token, in Sentry's words: said when it is refused. */
const SENTRY_SCOPES = "Organization: Read, Project: Read and Issue & Event: Read";

async function sentryToken(context: ToolContext): Promise<string> {
  const token = context.reads ? await context.reads.sentryToken() : null;
  if (!token) throw new ReadRefused(NOT_CONNECTED("Sentry"), "not_connected");
  return token;
}

async function sentry<T>(context: ToolContext, token: string, path: string): Promise<T> {
  try {
    return await sentryGet<T>((context.reads as NonNullable<ToolContext["reads"]>).fetch, token, path, signalOf(context), "error");
  } catch (error) {
    if (error instanceof SentryRefused) throw refused("Sentry", error.status, SENTRY_SCOPES);
    if (signalOf(context).aborted) throw error;
    throw unreachable("Sentry", error);
  }
}

/** An issue's tags as `sentry_error` answers them: only these, never a user's, a URL or a device's. */
export const SENTRY_TAGS = ["environment", "release", "level", "handled", "mechanism", "runtime", "runtime.name", "os.name", "browser.name", "transaction", "url.path"] as const;
const FRAMES_MOST = 50;

/** One stack frame: where it is, and nothing of what it held (no variables, no source lines, no absolute path). */
export interface Frame {
  file: string | null;
  function: string | null;
  line: number | null;
  in_app: boolean;
}

/**
 * The frames of an event's exception, the crash first: the 50 nearest the crash, every in-app frame of the stack kept
 * before a library one when there are more. Read from the newest exception (Sentry lists a chain oldest first).
 */
export function framesOf(event: unknown): { type: string | null; mechanism: string | null; handled: boolean | null; frames: Frame[]; total: number } {
  const exception = list(record(event).entries).map(record).find((entry) => entry.type === "exception");
  const values = list(record(exception?.data).values).map(record);
  const newest = values[values.length - 1] ?? {};
  const raw = list(record(newest.stacktrace).frames).map(record);
  const frames = raw
    .map((frame, at) => ({
      at,
      frame: {
        // `filename` is the path inside the app; `abs_path` can be a full URL with a query, so it is never read.
        file: said(frame.filename ?? frame.module, 200),
        function: said(frame.function, 200),
        line: whole(frame.lineNo ?? frame.lineno),
        in_app: frame.inApp === true || frame.in_app === true,
      },
    }))
    .reverse();
  const kept = frames.length <= FRAMES_MOST ? frames : [...frames.filter((one) => one.frame.in_app), ...frames.filter((one) => !one.frame.in_app)].slice(0, FRAMES_MOST).sort((a, b) => b.at - a.at);
  const mechanism = record(newest.mechanism);
  return {
    type: said(newest.type, 120),
    mechanism: said(mechanism.type, 60),
    handled: typeof mechanism.handled === "boolean" ? mechanism.handled : null,
    frames: kept.map((one) => one.frame),
    total: raw.length,
  };
}

/** The allowed tags of an event, `[{key, value}]` as Sentry lists them. */
export function tagsOf(event: unknown): Record<string, string> {
  const tags: Record<string, string> = {};
  for (const tag of list(record(event).tags).map(record)) {
    const key = typeof tag.key === "string" ? tag.key : "";
    const value = said(tag.value, 200);
    if ((SENTRY_TAGS as readonly string[]).includes(key) && value !== null) tags[key] = value;
  }
  return tags;
}

/** A Sentry id as an agent gives it: a short id ("FRAPP-API-3K") or the number. */
const SENTRY_ID = /^(?:[0-9]{1,20}|[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+){1,4})$/;

const sentryError = tool({
  name: "sentry_error",
  title: "One Sentry error",
  description:
    `One Sentry issue in ${Object.keys(SENTRY_PROJECTS).join(", ")}, read now with the console's own key, by its short id ("FRAPP-API-3K") or its number: title, culprit, level, status, project, first and last seen, how many events and people, the release and environment of its latest event, a few of its tags, and the stack of its latest event (file, function, line, in-app), the crash first. ` +
    "Never the user, the request, breadcrumbs, device details, frame variables or source lines. Use it instead of a Sentry connector; list_errors lists the new ones.",
  writes: false,
  family: "sentry",
  bounded: true,
  input: { id: { type: "string", description: 'The issue\'s short id ("FRAPP-API-3K") or its number.', max: 60 } },
  async run(context, args) {
    const id = args.id.trim();
    if (!SENTRY_ID.test(id)) throw new NotValid('"id" is not a Sentry short id ("FRAPP-API-3K") or number.');
    const token = await sentryToken(context);
    const issue = /^[0-9]+$/.test(id)
      ? record(await sentry(context, token, `/organizations/${SENTRY_ORG}/issues/${id}/`))
      : record(record(await sentry(context, token, `/organizations/${SENTRY_ORG}/shortids/${encodeURIComponent(id.toUpperCase())}/`)).group);
    const sentryId = typeof issue.id === "string" && /^[0-9]{1,20}$/.test(issue.id) ? issue.id : null;
    const project = said(record(issue.project).slug, 60);
    if (!sentryId || !project) throw new ReadRefused("Sentry's answer had no issue in it. Nothing was read.", "sentry_unreadable");
    if (!Object.hasOwn(SENTRY_PROJECTS, project)) throw new NotValid(`${id} is in ${project}, which is not one of ${Object.keys(SENTRY_PROJECTS).join(", ")}.`);
    const event = await sentry<unknown>(context, token, `/organizations/${SENTRY_ORG}/issues/${sentryId}/events/latest/`);
    const stack = framesOf(event);
    const tags = tagsOf(event);
    return {
      short_id: said(issue.shortId, 60),
      sentry_id: sentryId,
      // A title is "<type>: <message>", and a message can carry what a member typed: emails, long ids and numbers go, as when filing (sentry.ts `scrubbed`).
      title: scrubbedText(issue.title, 300),
      culprit: scrubbedText(issue.culprit, 200),
      level: said(issue.level, 20),
      status: said(issue.status, 20),
      substatus: said(issue.substatus, 40),
      project,
      first_seen: said(issue.firstSeen, 40),
      last_seen: said(issue.lastSeen, 40),
      events: whole(issue.count),
      people: whole(issue.userCount),
      first_release: said(record(issue.firstRelease).version, 120),
      last_release: said(record(issue.lastRelease).version, 120),
      latest_event: {
        at: said(record(event).dateCreated, 40),
        environment: tags.environment ?? null,
        release: said(record(record(event).release).version, 120) ?? tags.release ?? null,
        tags,
        exception: stack.type,
        mechanism: stack.mechanism,
        handled: stack.handled,
        frames: stack.frames,
        ...(stack.total > stack.frames.length ? { frames_left_out: stack.total - stack.frames.length } : {}),
      },
      sentry_url: webUrlOf(sentryId),
    };
  },
});

export const USAGE_CATEGORIES = ["error", "span", "transaction", "replay"] as const;
type UsageCategory = (typeof USAGE_CATEGORIES)[number];
/** Sentry's dataset for counting one category in one environment (events-stats), where it has one. */
const DATASET: Partial<Record<UsageCategory, string>> = { error: "errors", span: "spans", transaction: "transactions" };
/** How a category is named in the subscription's quota: Sentry's plural. */
const QUOTA_NAME: Record<UsageCategory, string> = { error: "errors", span: "spans", transaction: "transactions", replay: "replays" };

/** Sentry's projects by id, as `/projects/` lists them. */
async function projectIds(context: ToolContext, token: string): Promise<Map<string, string>> {
  const projects = list(await sentry(context, token, `/organizations/${SENTRY_ORG}/projects/`)).map(record);
  return new Map(projects.flatMap((project) => (typeof project.id === "string" && typeof project.slug === "string" ? [[project.id, project.slug] as [string, string]] : [])));
}

const dayOf = (value: unknown) => (typeof value === "string" ? value.slice(0, 10) : typeof value === "number" ? new Date(value * 1000).toISOString().slice(0, 10) : null);

/**
 * Per project and day, what Sentry accepted and what it dropped (`stats_v2`, every outcome but accepted counted as
 * dropped). Pure, so a spec can hand it any answer.
 */
export function usageRows(answer: unknown, slugs: ReadonlyMap<string, string>): { day: string; project: string; accepted: number; dropped: number }[] {
  const intervals = list(record(answer).intervals).map(dayOf);
  const rows = new Map<string, { day: string; project: string; accepted: number; dropped: number }>();
  for (const group of list(record(answer).groups).map(record)) {
    const by = record(group.by);
    const project = slugs.get(String(by.project)) ?? (by.project === undefined ? "all" : `project ${String(by.project).slice(0, 20)}`);
    const series = list(record(group.series)["sum(quantity)"]);
    series.forEach((quantity, at) => {
      const day = intervals[at];
      const n = whole(quantity) ?? 0;
      if (!day) return;
      const key = `${day} ${project}`;
      const row = rows.get(key) ?? { day, project, accepted: 0, dropped: 0 };
      if (by.outcome === "accepted") row.accepted += n;
      else row.dropped += n;
      rows.set(key, row);
    });
  }
  return [...rows.values()].sort((a, b) => a.day.localeCompare(b.day) || a.project.localeCompare(b.project));
}

/** The org's reserved quota for a category, where the subscription answers the token; null where it does not. */
async function quotaOf(context: ToolContext, token: string, category: UsageCategory): Promise<{ reserved: number | null; period_start: string | null; period_end: string | null } | null> {
  try {
    const customer = record(await sentry(context, token, `/customers/${SENTRY_ORG}/`));
    const reserved = whole(record(record(customer.categories)[QUOTA_NAME[category]]).reserved);
    return { reserved, period_start: said(customer.onDemandPeriodStart, 40), period_end: said(customer.onDemandPeriodEnd, 40) };
  } catch (error) {
    if (signalOf(context).aborted) throw error;
    return null;
  }
}

const sentryUsage = tool({
  name: "sentry_usage",
  title: "How much Sentry took",
  description:
    "How many errors, spans, transactions or replays Sentry took over the last days, per project and day (UTC): accepted, and dropped (rate-limited, filtered or invalid), with the org's reserved quota where Sentry answers it. " +
    'Give "environment" ("staging", "production") to count only that environment\'s, per day (Sentry counts those from what it stored, so dropped is not known there). Use it to answer "what span volume did staging send yesterday".',
  writes: false,
  family: "sentry",
  bounded: true,
  input: {
    days: DAYS,
    category: { type: "string", description: 'What to count. "error" when left out.', enum: USAGE_CATEGORIES, optional: true },
    project: { type: "string", description: "Only this project.", enum: Object.keys(SENTRY_PROJECTS), optional: true },
    environment: { type: "string", description: 'Only this environment ("staging", "production"); not for replays.', max: 40, optional: true },
  },
  async run(context, args) {
    const category: UsageCategory = args.category ?? "error";
    if (args.environment !== undefined && !/^[a-z0-9_-]{1,40}$/.test(args.environment)) throw new NotValid('"environment" is not an environment\'s name ("staging", "production").');
    const token = await sentryToken(context);
    const slugs = await projectIds(context, token);
    const projectId = args.project ? ([...slugs].find(([, slug]) => slug === args.project)?.[0] ?? null) : null;
    if (args.project && !projectId) throw new ReadRefused(`Sentry's token does not see ${args.project}. Nothing was read.`, "sentry_no_project");
    const period = `statsPeriod=${args.days}d&interval=1d`;
    if (args.environment !== undefined) {
      const dataset = DATASET[category];
      if (!dataset) throw new NotValid(`Sentry does not count ${category}s by environment. Leave "environment" out.`);
      const projects = projectId ? [projectId] : [...slugs].filter(([, slug]) => Object.hasOwn(SENTRY_PROJECTS, slug)).map(([id]) => id);
      const query = `dataset=${dataset}&yAxis=count()&${period}&environment=${encodeURIComponent(args.environment)}${projects.map((id) => `&project=${id}`).join("")}`;
      const answer = record(await sentry(context, token, `/organizations/${SENTRY_ORG}/events-stats/?${query}`));
      const days = list(answer.data).flatMap((point) => {
        const [at, counts] = list(point);
        const day = dayOf(at);
        return day ? [{ day, count: whole(record(list(counts)[0]).count) ?? 0 }] : [];
      });
      const shown = capped(days);
      return {
        category,
        environment: args.environment,
        project: args.project ?? Object.keys(SENTRY_PROJECTS).join(", "),
        days: shown.rows,
        ...(shown.more ? { more: true } : {}),
        total: days.reduce((sum, one) => sum + one.count, 0),
        counted: "Stored events, per UTC day. Dropped ones are not counted here: leave environment out for accepted and dropped.",
      };
    }
    const query = `field=sum(quantity)&groupBy=outcome&groupBy=project&category=${category}&${period}${projectId ? `&project=${projectId}` : ""}`;
    // The quota is read alongside, so the optional read never costs the rows their time.
    const [stats, quota] = await Promise.all([sentry(context, token, `/organizations/${SENTRY_ORG}/stats_v2/?${query}`), quotaOf(context, token, category)]);
    const rows = usageRows(stats, slugs);
    const shown = capped(rows);
    return {
      category,
      rows: shown.rows,
      ...(shown.more ? { more: true } : {}),
      accepted: rows.reduce((sum, one) => sum + one.accepted, 0),
      dropped: rows.reduce((sum, one) => sum + one.dropped, 0),
      quota: quota ?? "The quota is not readable with this token.",
    };
  },
});

// ── PostHog ──────────────────────────────────────────────────────────────────

/** The one property `analytics_query` may group by, each as the HogQL that reads it: never a person's, never an id. */
export const ANALYTICS_GROUPS = { event: "event", platform: "properties.$lib", app_version: "properties.$app_version", release: "properties.$app_build", none: null } as const;
type AnalyticsGroup = keyof typeof ANALYTICS_GROUPS;
/** An event's name as PostHog writes it ("$pageview", "chat_message_sent"). */
const EVENT_NAME = /^[$A-Za-z0-9_][A-Za-z0-9_ .:/-]{0,99}$/;

/** The HogQL `analytics_query` runs: built here from the allowed fields alone, the event passed as a placeholder's value. */
export function analyticsHogql(days: number, group: AnalyticsGroup, event: string | null): string {
  const by = ANALYTICS_GROUPS[group];
  return [
    `select toDate(timestamp) as day${by ? `, toString(${by}) as value` : ""}, count() as events`,
    "from events",
    `where timestamp >= toStartOfDay(now()) - interval ${Math.floor(days)} day${event !== null ? " and event = {event}" : ""}`,
    `group by day${by ? ", value" : ""}`,
    // Newest day first, so a cut at the row bound leaves out the oldest days, never yesterday's.
    `order by day desc${by ? ", events desc" : ""}`,
    "limit 201",
  ].join(" ");
}

async function posthog(context: ToolContext, key: { key: string; host: string }, path: string, body?: unknown): Promise<unknown> {
  const reads = context.reads as NonNullable<ToolContext["reads"]>;
  let response: Response;
  try {
    response = await reads.fetch(`https://${key.host}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${key.key}`, Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      redirect: "error",
      signal: signalOf(context),
    });
  } catch (error) {
    if (signalOf(context).aborted) throw error;
    throw unreachable("PostHog", error);
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw refused("PostHog", response.status, "project:read and query:read");
  }
  return response.json();
}

const analyticsQuery = tool({
  name: "analytics_query",
  title: "PostHog event counts",
  description:
    "How many times PostHog saw events over the last days, per UTC day, read now with the console's own key: every event, or one by its name, grouped by nothing or by one of event (its name), platform (the SDK: web or mobile), app_version or release, newest day first. " +
    "The console writes the query itself from these fields: never a person's properties, never an id. Use it instead of a PostHog connector.",
  writes: false,
  family: "analytics",
  bounded: true,
  input: {
    days: DAYS,
    event: { type: "string", description: 'Only this event, by its name ("$pageview", "$screen", "chat_message_sent").', max: 100, optional: true },
    group_by: { type: "string", description: 'One property to split by. "none" when left out.', enum: Object.keys(ANALYTICS_GROUPS) as AnalyticsGroup[], optional: true },
    project: { type: "string", description: "The PostHog project's name, when the key sees more than one. The first it lists when left out.", max: 100, optional: true },
  },
  async run(context, args) {
    if (args.event !== undefined && !EVENT_NAME.test(args.event)) throw new NotValid('"event" is not an event\'s name.');
    const key = context.reads ? await context.reads.posthog() : null;
    if (!key) throw new ReadRefused(NOT_CONNECTED("PostHog"), "not_connected");
    const projects = list(record(await posthog(context, key, "/api/projects/")).results)
      .map(record)
      .flatMap((one) => (typeof one.id === "number" && typeof one.name === "string" ? [{ id: one.id, name: one.name }] : []));
    const project = args.project ? projects.find((one) => one.name.toLowerCase() === args.project?.toLowerCase()) : projects[0];
    if (!project) throw new ReadRefused(args.project ? `PostHog's key sees no project named ${args.project}: it sees ${projects.map((one) => one.name).join(", ") || "none"}.` : "PostHog's key sees no project.", "posthog_no_project");
    const group: AnalyticsGroup = args.group_by ?? "none";
    const query = { kind: "HogQLQuery", query: analyticsHogql(args.days, group, args.event ?? null), ...(args.event !== undefined ? { values: { event: args.event } } : {}) };
    const answer = record(await posthog(context, key, `/api/projects/${project.id}/query/`, { query }));
    const rows = list(answer.results).map((row) => {
      const cells = list(row);
      return group === "none" ? { day: dayOf(cells[0]), events: whole(cells[1]) ?? 0 } : { day: dayOf(cells[0]), [group]: said(cells[1], 120) || "(not set)", events: whole(cells[2]) ?? 0 };
    });
    const shown = capped(rows);
    return {
      project: project.name,
      event: args.event ?? "every event",
      group_by: group,
      rows: shown.rows,
      ...(shown.more ? { more: true } : {}),
      // Of the rows shown: with `more`, older days were left out.
      total: shown.rows.reduce((sum, one) => sum + (one.events as number), 0),
    };
  },
});

// ── The console's own records ────────────────────────────────────────────────

export const RECORDS = ["audit", "meter", "starts", "slow_queries"] as const;
type Records = (typeof RECORDS)[number];
/** What each record can be narrowed by. */
const FILTERS: Record<Records, readonly ("since" | "account" | "person" | "issue")[]> = {
  audit: ["since", "person", "issue"],
  meter: ["since", "account"],
  starts: ["since", "account", "person", "issue"],
  slow_queries: [],
};

const at = (value: unknown) => (value instanceof Date ? value.toISOString() : typeof value === "string" ? new Date(value).toISOString() : null);

/** An audit row's detail as one line, blanked of anything shaped like a secret. */
const detailOf = (value: unknown) => said(typeof value === "string" ? value : JSON.stringify(value ?? {}), 500);

/** Where `pg_stat_statements` may be, when the extension is on: Supabase puts it in `extensions`. Only these are read. */
const STATEMENTS = ["extensions.pg_stat_statements", "public.pg_stat_statements"] as const;

async function readRecords(context: ToolContext, what: Records, filters: { since: Date; account?: string; person?: string; issue?: number }): Promise<Record<string, unknown>[]> {
  const { db } = context;
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, value: unknown) => {
    params.push(value);
    where.push(sql.replaceAll("?", `$${params.length}`));
  };
  // One more than a bounded read answers, so `capped` knows whether rows were left out.
  const most = BOUNDS.rows + 1;
  if (what === "audit") {
    add("at >= ?", filters.since);
    if (filters.person) add("actor_login = ?", filters.person);
    if (filters.issue) add("(detail->>'number' = ? or detail->>'issue' = ?)", String(filters.issue));
    const rows = await boundedQuery<{ id: string | number; at: Date; actor_login: string | null; action: string; detail: unknown }>(
      db,
      `select id, at, actor_login, action, detail from console.audit_log where ${where.join(" and ")} order by at desc, id desc limit ${most}`,
      params,
    );
    return rows.map((row) => ({ id: Number(row.id), at: at(row.at), by: row.actor_login, action: row.action, detail: detailOf(row.detail) }));
  }
  if (what === "meter") {
    add("read_at >= ?", filters.since);
    if (filters.account) add("label = ?", filters.account);
    const rows = await boundedQuery<{ label: string; read_at: Date; session_percent: number; weekly_percent: number }>(
      db,
      `select label, read_at, session_percent, weekly_percent from console.account_meter_readings where ${where.join(" and ")} order by read_at desc limit ${most}`,
      params,
    );
    return rows.map((row) => ({ account: row.label, at: at(row.read_at), session_percent: row.session_percent, weekly_percent: row.weekly_percent }));
  }
  if (what === "starts") {
    add("created_at >= ?", filters.since);
    if (filters.account) add("account_label = ?", filters.account);
    if (filters.person) add("by_login = ?", filters.person);
    if (filters.issue) add("issue = ?", filters.issue);
    const rows = await boundedQuery<{ id: string | number; created_at: Date; account_github_id: string | number; account_label: string; kind: string; depth: string; issue: number | null; by_login: string; outcome: string; reason: string | null; session_url: string | null }>(
      db,
      `select id, created_at, account_github_id, account_label, kind, depth, issue, by_login, outcome, reason, session_url from console.agent_starts where ${where.join(" and ")} order by created_at desc, id desc limit ${most}`,
      params,
    );
    return rows.map((row) => ({ start: Number(row.id), at: at(row.created_at), account: row.account_label, kind: row.kind, depth: row.depth, issue: row.issue, by: row.by_login, outcome: row.outcome, reason: said(row.reason, 120),
      // A session's page is its own account's person's alone, as list_starts and the pages give it (tools-agents.ts `placedFields`).
      ...(Number(row.account_github_id) === context.caller.githubId ? { session_url: row.session_url } : {}),
    }));
  }
  // The slowest statements, by their mean time: Postgres's own statistics, which keep the statement's shape with its values as $1, $2.
  const found = await boundedQuery<{ schema: string }>(db, "select n.nspname as schema from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_stat_statements'");
  const name = STATEMENTS.find((one) => one === `${found[0]?.schema}.pg_stat_statements`) ?? null;
  if (name === null) {
    throw new ReadRefused("The console's database does not have pg_stat_statements on, so its slowest queries can't be read. Nothing was read.", "no_statements");
  }
  try {
    const rows = await boundedQuery<{ calls: string | number; mean_ms: string | number; total_ms: string | number; rows: string | number; query: string }>(
      db,
      `select calls, round(mean_exec_time::numeric, 1) as mean_ms, round(total_exec_time::numeric) as total_ms, rows, left(query, 400) as query from ${name} order by mean_exec_time desc limit 20`,
    );
    return rows.map((row) => ({ calls: Number(row.calls), mean_ms: Number(row.mean_ms), total_ms: Number(row.total_ms), rows: Number(row.rows), query: said(row.query, 400) }));
  } catch (error) {
    // 42501, insufficient_privilege: the console's role may not read every statement.
    if ((error as { code?: unknown } | null)?.code === "42501") throw new ReadRefused("The console's database role may not read pg_stat_statements. Nothing was read.", "no_statements_grant");
    throw error;
  }
}

const consoleRecords = tool({
  name: "console_records",
  title: "The console's own records",
  description:
    "The console's own records, newest first: the audit log (who changed what on the console), the usage meter's readings of each Claude account, the agents it started, or its database's slowest queries (Postgres's statistics, top 20 by mean time). " +
    'Narrow by "since", an account (a connection\'s name), a person (a GitHub login) or an issue, where the record has one. Use it instead of asking for the console\'s database.',
  writes: false,
  family: "records",
  bounded: true,
  input: {
    what: { type: "string", description: "Which record: audit, meter, starts or slow_queries.", enum: RECORDS },
    since: { type: "string", description: "Only rows at or after this moment, as ISO 8601 (2026-12-11T00:00:00Z). The last 7 days when left out.", max: 40, optional: true },
    account: { type: "string", description: "Only this Claude account, by its connection's name (meter, starts).", max: 80, optional: true },
    person: { type: "string", description: "Only this person, by GitHub login (audit, starts).", max: 60, optional: true },
    issue: { type: "integer", description: "Only rows about this issue (audit, starts).", min: 1, optional: true },
  },
  about: "issue",
  async run(context, args) {
    const since = args.since !== undefined ? new Date(args.since) : new Date(context.now.getTime() - 7 * 86_400_000);
    if (Number.isNaN(since.getTime()) || !/^\d{4}-\d{2}-\d{2}/.test(args.since ?? "2000-01-01")) throw new NotValid('"since" is not an ISO 8601 time.');
    // A filter the record does not have is refused, never dropped: an agent would read every row as the filtered ones.
    const unused = (["since", "account", "person", "issue"] as const).filter((name) => args[name] !== undefined && !FILTERS[args.what].includes(name));
    if (unused.length) throw new NotValid(`${args.what} can't be narrowed by ${unused.join(" or ")}: it takes ${FILTERS[args.what].join(", ") || "no filter"}.`);
    const rows = await readRecords(context, args.what, { since, ...(args.account ? { account: args.account } : {}), ...(args.person ? { person: args.person } : {}), ...(args.issue ? { issue: args.issue } : {}) });
    const shown = capped(rows);
    return { what: args.what, ...(args.what === "slow_queries" ? {} : { since: since.toISOString() }), rows: shown.rows, ...(shown.more ? { more: true } : {}) };
  },
});

export const READ_TOOLS: Tool[] = [sentryError, sentryUsage, analyticsQuery, consoleRecords];

/** Each read tool's family, for the call log (tools-calls.ts), which shows no switched-off family's answers. */
export const READ_FAMILY_OF: ReadonlyMap<string, ReadFamily> = new Map(READ_TOOLS.flatMap((one) => (one.family ? [[one.name, one.family] as [string, ReadFamily]] : [])));
