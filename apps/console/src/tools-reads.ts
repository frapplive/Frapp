/**
 * The read tools (#7762): what an agent would otherwise need a connector or a blocked host for, read through the
 * console with the keys it already keeps (connections.ts), so agents read concrete facts instead of guessing.
 *
 * - `sentry_error`: one Sentry issue, and the stack and device of its latest event.
 * - `sentry_events`: an issue's recent events, newest first.
 * - `sentry_event`: one event: its stack, device, OS and app, and its breadcrumbs, each rebuilt field by field.
 * - `sentry_usage`: how many errors, spans, transactions or replays Sentry took, per project and day.
 * - `analytics_query`: PostHog event counts by day and one allowed property.
 * - `metric`: counts about production's chapters, by name from a fixed list (lake.ts).
 * - `console_records`: the console's own audit log, meter readings, starts, and its slowest queries.
 *
 * Each only reads, and each is held to tool-kit.ts `BOUNDS` (5 seconds, 200 rows, 20 calls a minute per session).
 * What is copied from an answer is named field by field, never passed through: a Sentry event's user, request,
 * extra data, frame variables and source lines, a device's name, and PostHog's people and distinct ids, never reach an
 * agent. Breadcrumbs and contexts pass only the fields `crumbOf` and `CONTEXT_FIELDS` name. Text a person or a program wrote passes secret-shapes.ts on the way out. A key is used here and never
 * answered. The owner can switch a family off for one person (tool-switches.ts); `metric` holds no person and no name, and is in none.
 */

import { NotValid } from "./github-act.js";
import type { ReadFamily } from "./tool-switches.js";
import { withoutSecretShapes } from "./secret-shapes.js";
import { refusalWords, scrubbed, SENTRY_ENVIRONMENTS, SENTRY_ORG, SENTRY_PROJECTS, SentryRefused, sentryGet, webUrlOf } from "./sentry.js";
import { BOUNDS, boundedQuery, capped, ReadRefused, tool, type Tool, type ToolContext } from "./tool-kit.js";
import { posthogRequest } from "./posthog-http.js";
import { LakeNotReady, type NamelessLake } from "./lake.js";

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
const SENTRY_TAGS = ["environment", "release", "level", "handled", "mechanism", "runtime", "runtime.name", "os.name", "browser.name", "transaction", "url.path"] as const;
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

/** The allowed tags of an event, `[{key, value}]` as Sentry lists them: `SENTRY_TAGS`, or the list given. */
export function tagsOf(event: unknown, allowed: readonly string[] = SENTRY_TAGS): Record<string, string> {
  const tags: Record<string, string> = {};
  for (const tag of list(record(event).tags).map(record)) {
    const key = typeof tag.key === "string" ? tag.key : "";
    const value = said(tag.value, 200);
    if (allowed.includes(key) && value !== null) tags[key] = value;
  }
  return tags;
}

/** A Sentry id as an agent gives it: a short id ("FRAPP-API-3K") or the number. */
const SENTRY_ID = /^(?:[0-9]{1,20}|[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+){1,4})$/;
/** One event as an agent names it: Sentry's 32-hex event id, or which one of the issue's. */
const EVENT_ID = /^(?:[0-9a-fA-F]{32}|latest|oldest|recommended)$/;
/** A release as Sentry names it ("live.frapp.mobile.staging@0.17.0+34"), for the events filter. */
const RELEASE = /^[A-Za-z0-9._@+-]{1,120}$/;

const NO_CONNECTOR = "Use it instead of a Sentry connector.";
const ID_INPUT = { type: "string", description: 'The issue\'s short id ("FRAPP-API-3K") or its number.', max: 60 } as const;

/** The issue an agent named, read now with the console's token; refused when it is not in one of the Frapp projects. */
async function issueNamed(context: ToolContext, given: string): Promise<{ token: string; issue: Record<string, unknown>; sentryId: string; project: string }> {
  const id = given.trim();
  if (!SENTRY_ID.test(id)) throw new NotValid('"id" is not a Sentry short id ("FRAPP-API-3K") or number.');
  const token = await sentryToken(context);
  const issue = /^[0-9]+$/.test(id)
    ? record(await sentry(context, token, `/organizations/${SENTRY_ORG}/issues/${id}/`))
    : record(record(await sentry(context, token, `/organizations/${SENTRY_ORG}/shortids/${encodeURIComponent(id.toUpperCase())}/`)).group);
  const sentryId = typeof issue.id === "string" && /^[0-9]{1,20}$/.test(issue.id) ? issue.id : null;
  const project = said(record(issue.project).slug, 60);
  if (!sentryId || !project) throw new ReadRefused("Sentry's answer had no issue in it. Nothing was read.", "sentry_unreadable");
  if (!Object.hasOwn(SENTRY_PROJECTS, project)) throw new NotValid(`${id} is in ${project}, which is not one of ${Object.keys(SENTRY_PROJECTS).join(", ")}.`);
  return { token, issue, sentryId, project };
}

// ── What an event says about the phone or browser, and what led up to it ─────

/**
 * The fields of an event's contexts that are kept, per context: what the phone or browser was, never whose. A
 * device's `name` ("Sam's iPhone"), its ids, timezone, locale, boot time and battery are left out, as is every
 * other context (`user`, `trace`, `culture`, custom ones a caller set).
 */
const CONTEXT_FIELDS = {
  device: ["family", "model", "model_id", "arch", "simulator", "memory_size", "free_memory", "usable_memory", "low_memory", "orientation", "thermal_state", "processor_count"],
  os: ["name", "version", "build"],
  app: ["app_name", "app_version", "app_build", "app_identifier", "in_foreground", "app_memory"],
  runtime: ["name", "version"],
  browser: ["name", "version"],
  // Which over-the-air update was running, where Expo's SDK reports it.
  expo_updates: ["update_id", "channel", "runtime_version", "is_embedded_launch"],
} as const satisfies Record<string, readonly string[]>;

const plainValue = (value: unknown): string | number | boolean | null =>
  typeof value === "boolean" ? value : typeof value === "number" ? (Number.isFinite(value) ? value : null) : said(value, 120);

/** The kept fields of an event's contexts (`CONTEXT_FIELDS`), an empty context left out. */
export function contextsOf(event: unknown): Record<string, Record<string, string | number | boolean>> {
  const contexts = record(record(event).contexts);
  const kept: Record<string, Record<string, string | number | boolean>> = {};
  for (const [name, fields] of Object.entries(CONTEXT_FIELDS)) {
    const source = record(contexts[name]);
    const out: Record<string, string | number | boolean> = {};
    for (const field of fields) {
      const value = plainValue(source[field]);
      if (value !== null) out[field] = value;
    }
    if (Object.keys(out).length) kept[name] = out;
  }
  return kept;
}

/** The kinds of breadcrumb an agent can ask for, each from Sentry's category or type. */
const CRUMB_KINDS = ["navigation", "tap", "screen", "network", "console", "system", "other"] as const;
export type CrumbKind = (typeof CRUMB_KINDS)[number];

/** One breadcrumb as the console answers it: the kept fields only (`crumbOf`). */
export interface Crumb {
  at: string | null;
  kind: CrumbKind;
  category: string | null;
  level: string | null;
  message?: string | null;
  from?: string | null;
  to?: string | null;
  path?: string[];
  view?: string | null;
  screen?: string | null;
  parent?: string | null;
  method?: string | null;
  status?: number | null;
  url?: string | null;
  action?: string | null;
}

/** Which kind a breadcrumb is, by its category first and its type after. */
function kindOf(category: string, type: string): CrumbKind {
  if (category === "ui.lifecycle") return "screen";
  if (category.startsWith("navigation")) return "navigation";
  if (category === "touch" || category.startsWith("ui.") || type === "user") return "tap";
  if (category === "fetch" || category === "xhr" || category === "http" || type === "http") return "network";
  if (category === "console") return "console";
  if (category.startsWith("device.") || category.startsWith("app.") || type === "system") return "system";
  return "other";
}

/** Percent-encoding undone, so an encoded email ("sam%40example.com") meets `scrubbed` as one. */
const decoded = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/** A route or a path: its query and fragment cut, then what could be a member's (an email, an IP, an id, a long number) taken out. */
const route = (value: unknown) =>
  // Scrubbed a segment at a time, so an email in one segment takes only that segment, not the whole path.
  typeof value === "string" ? said(decoded(value.split(/[?#]/)[0] ?? "").split("/").map(scrubbed).join("/"), 200) : null;

/** A URL as host and path: the scheme, the query and the fragment go, then ids, emails and long numbers. A URL that is not http(s) (a `data:` URL holds its payload) is its scheme alone. */
export function hostAndPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    // A relative URL: its path alone.
    return route(value);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return said(url.protocol, 20);
  return route(`${url.host}${url.pathname}`);
}

/** A code name: a component ("BottomSheetTextInput", "Animated(Anonymous)") or a view controller, never with a space. Anything else is not one. */
const CODE_NAME = /^[A-Za-z_$][A-Za-z0-9_$.()<>-]{0,99}$/;
const codeName = (value: unknown): string | null => (typeof value === "string" && CODE_NAME.test(value) ? value : null);
/** A source file a component names ("sheet.tsx", "components/Row.tsx"). */
const FILE_NAME = /^[A-Za-z0-9_.@/-]{1,120}$/;
const fileName = (value: unknown): string | null => (typeof value === "string" && FILE_NAME.test(value) ? value : null);
/** The class an iOS view names first ("<UIKeyboardDockItemButton: 0x12da5ad80; opaque = false>"), never its address or state. */
const viewClass = (value: unknown): string | null => (typeof value === "string" ? (/^<([A-Za-z_][A-Za-z0-9_.]{0,99})[:>]/.exec(value)?.[1] ?? null) : null);
const PATH_MOST = 20;

/** React Native's touch message names the element, by its label or text when it has one, else by its component. */
const TOUCHED = "Touch event within element: ";
/**
 * A tap's message, by what recorded it. React Native's names the element: kept only when it is one of the
 * component names in the crumb's own path, since a label ("Jordan", "Congrats") looks like a code name too. iOS's
 * is the gesture's selector ("_handleMultiTapGesture:"). The browser's is a CSS selector, its quoted values and
 * attributes taken out here as the app's own scrubber already does (packages/observability).
 */
export function tapMessage(value: unknown, components: readonly string[] = []): string | null {
  if (typeof value !== "string") return null;
  if (value.startsWith(TOUCHED)) {
    const element = value.slice(TOUCHED.length);
    return `${TOUCHED}${components.includes(element) ? element : HIDDEN}`;
  }
  if (/^[A-Za-z_][A-Za-z0-9_:]{0,99}$/.test(value)) return value;
  // Quoted values first, so a "]" inside one cannot end the attribute early; then each attribute, then anything left after a "[".
  return scrubbedText(value.replace(/(["'])(?:(?!\1).)*\1/g, "").replace(/\[[^\]]*\]/g, "").replace(/\[.*$/, ""), 160);
}

/** A breadcrumb's time, as Sentry gives it (ISO text or seconds), in ISO. */
const crumbAt = (value: unknown): string | null => {
  const at = typeof value === "number" ? new Date(value * 1000) : typeof value === "string" ? new Date(value) : null;
  return at && !Number.isNaN(at.getTime()) ? at.toISOString() : null;
};

/**
 * One breadcrumb, rebuilt field by field for its kind; anything not named here is dropped.
 * - navigation: the message and the from and to routes, scrubbed.
 * - tap: the message (`tapMessage`), the component path's names and files, and an iOS view's class.
 *   Never a label, a title or the touched text.
 * - screen: the screen and its parent controller's class names. Never the title or the window.
 * - network: method, status, and the URL's host and path. Never the query, a body or headers.
 * - system: the action, state or position the device reported.
 * - console and other: the message, scrubbed and cut to 160 characters. Never `data`.
 */
export function crumbOf(raw: unknown): Crumb {
  const crumb = record(raw);
  const data = record(crumb.data);
  const category = typeof crumb.category === "string" ? crumb.category : "";
  const kind = kindOf(category, typeof crumb.type === "string" ? crumb.type : "");
  const base: Crumb = { at: crumbAt(crumb.timestamp), kind, category: said(category, 60), level: said(crumb.level, 20) };
  switch (kind) {
    case "navigation":
      return { ...base, message: route(crumb.message), from: route(data.from), to: route(data.to) };
    case "tap": {
      const steps = list(data.path)
        .map(record)
        .slice(0, PATH_MOST)
        .flatMap((step) => {
          const name = codeName(step.name);
          return name ? [{ name, file: fileName(step.file) }] : [];
        });
      const path = steps.map((step) => (step.file ? `${step.name} (${step.file})` : step.name));
      return { ...base, message: tapMessage(crumb.message, steps.map((step) => step.name)), ...(path.length ? { path } : {}), ...(viewClass(data.view) ? { view: viewClass(data.view) } : {}) };
    }
    case "screen":
      return { ...base, screen: codeName(data.screen), parent: codeName(data.parentViewController) };
    case "network":
      return { ...base, method: said(data.method, 10), status: whole(data.status_code), url: hostAndPath(data.url) };
    case "system":
      return { ...base, action: said(data.action ?? data.state ?? data.position, 80) };
    default:
      return { ...base, message: scrubbedText(crumb.message, 160) };
  }
}

const CRUMBS_MOST = 100;

/** An event's breadcrumbs as `crumbOf` keeps them, the newest last: the `most` nearest the error, of the kinds asked. */
export function crumbsOf(event: unknown, kinds: readonly CrumbKind[] | null, most: number): { crumbs: Crumb[]; total: number } {
  const entry = list(record(event).entries).map(record).find((one) => one.type === "breadcrumbs");
  const all = list(record(entry?.data).values).map(crumbOf);
  const asked = kinds ? all.filter((one) => kinds.includes(one.kind)) : all;
  // `slice(-0)` would be every one.
  return { crumbs: most > 0 ? asked.slice(-most) : [], total: asked.length };
}

/** Comma-separated kinds as an agent gives them, each checked. */
function kindsOf(given: string | undefined): CrumbKind[] | null {
  if (given === undefined || given.trim() === "") return null;
  const kinds = given.split(",").map((one) => one.trim().toLowerCase());
  const wrong = kinds.filter((one) => !(CRUMB_KINDS as readonly string[]).includes(one));
  if (wrong.length) throw new NotValid(`"kinds" has ${wrong.join(", ")}, which is not one of: ${CRUMB_KINDS.join(", ")}.`);
  return kinds as CrumbKind[];
}

/** An event's release, by its own field or its tag. */
const releaseOf = (event: unknown, tags: Record<string, string>) => said(record(record(event).release).version, 120) ?? tags.release ?? null;

/** What `sentry_error` and `sentry_event` both answer of one event: when and where, its kept tags and contexts, and its stack. */
function eventFacts(event: unknown) {
  const stack = framesOf(event);
  const tags = tagsOf(event);
  return {
    event_id: said(record(event).eventID ?? record(event).id, 40),
    at: said(record(event).dateCreated, 40),
    environment: tags.environment ?? null,
    release: releaseOf(event, tags),
    tags,
    contexts: contextsOf(event),
    exception: stack.type,
    mechanism: stack.mechanism,
    handled: stack.handled,
    frames: stack.frames,
    ...(stack.total > stack.frames.length ? { frames_left_out: stack.total - stack.frames.length } : {}),
  };
}

/** The event-list row's tags: these and no others (never a user's, a URL or a server's name). */
const EVENT_ROW_TAGS = ["environment", "release", "dist", "os", "os.name", "device", "device.family", "browser", "level", "handled", "transaction"] as const;

const sentryError = tool({
  name: "sentry_error",
  title: "One Sentry error",
  description:
    `One Sentry issue in ${Object.keys(SENTRY_PROJECTS).join(", ")}, read now with the console's own key, by its short id ("FRAPP-API-3K") or its number: title, culprit, level, status, project, first and last seen, how many events and people, the release and environment of its latest event, a few of its tags, its device, OS and app version, and the stack of its latest event (file, function, line, in-app), the crash first. ` +
    `For the breadcrumbs (screens, taps, network calls, console lines before the error) read sentry_event; for its other events, sentry_events. Never the user, the request, frame variables or source lines. ${NO_CONNECTOR} list_errors lists the new ones.`,
  writes: false,
  family: "sentry",
  bounded: true,
  input: { id: ID_INPUT },
  async run(context, args) {
    const { token, issue, sentryId, project } = await issueNamed(context, args.id);
    const event = await sentry<unknown>(context, token, `/organizations/${SENTRY_ORG}/issues/${sentryId}/events/latest/`);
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
      latest_event: eventFacts(event),
      sentry_url: webUrlOf(sentryId),
    };
  },
});

const EVENTS_MOST = 25;

const sentryEvents = tool({
  name: "sentry_events",
  title: "A Sentry error's events",
  description:
    "The recent events (occurrences) of one Sentry issue, newest first, read now with the console's own key: each event's id, time, environment, release, OS, device model and a few other tags. " +
    `Give "environment" or "release" to see only those. Read one with sentry_event and its id. Never the user, IPs or the request. ${NO_CONNECTOR}`,
  writes: false,
  family: "sentry",
  bounded: true,
  input: {
    id: ID_INPUT,
    environment: { type: "string", description: "Only this environment's events.", enum: SENTRY_ENVIRONMENTS, optional: true },
    release: { type: "string", description: 'Only this release\'s events ("live.frapp.mobile.staging@0.17.0+34").', max: 120, optional: true },
    most: { type: "integer", description: `How many, from 1 to ${EVENTS_MOST}. 10 when left out.`, min: 1, max: EVENTS_MOST, optional: true },
  },
  async run(context, args) {
    if (args.release !== undefined && !RELEASE.test(args.release)) throw new NotValid('"release" is not a release name ("live.frapp.mobile.staging@0.17.0+34").');
    const { token, issue, sentryId } = await issueNamed(context, args.id);
    const query = new URLSearchParams();
    if (args.environment) query.append("environment", args.environment);
    if (args.release) query.append("query", `release:"${args.release}"`);
    const listed = list(await sentry(context, token, `/organizations/${SENTRY_ORG}/issues/${sentryId}/events/${query.size ? `?${query.toString()}` : ""}`)).map(record);
    const most = args.most ?? 10;
    const rows = listed.slice(0, most).map((event) => {
      const tags = tagsOf(event, EVENT_ROW_TAGS);
      return { event_id: said(event.eventID ?? event.id, 40), at: said(event.dateCreated, 40), environment: tags.environment ?? null, release: tags.release ?? null, tags };
    });
    return {
      short_id: said(issue.shortId, 60),
      sentry_id: sentryId,
      events: rows,
      ...(listed.length > most ? { more: true } : {}),
      sentry_url: webUrlOf(sentryId),
    };
  },
});

const sentryEvent = tool({
  name: "sentry_event",
  title: "One Sentry event",
  description:
    'One event of a Sentry issue, read now with the console\'s own key: "latest" (the default), "oldest", "recommended", or an event id from sentry_events. ' +
    "Its time, environment, release, tags, device, OS and app version (and the over-the-air update, where Expo reports it), its stack (the crash first), and its breadcrumbs, the newest last: the screens, taps, network calls, console lines and system events that led up to the error. " +
    "A phone's native report (an app hang, a crash) carries the most: routes, URL paths and the components a tap went through. A JavaScript error's crumbs mostly carry only their category and message, because the apps drop the rest before sending. " +
    `Give "kinds" (${CRUMB_KINDS.join(", ")}) to see only those breadcrumbs. Taps name the components touched, never their labels or the text; screens name the view, never its title; network calls show method, status, host and path, never the query or body; console lines are scrubbed and cut short. Never the user, IPs, the request, frame variables or source lines. ${NO_CONNECTOR}`,
  writes: false,
  family: "sentry",
  bounded: true,
  input: {
    id: ID_INPUT,
    event: { type: "string", description: 'An event id from sentry_events, or "latest", "oldest" or "recommended". "latest" when left out.', max: 40, optional: true },
    kinds: { type: "string", description: `Only these breadcrumb kinds, comma-separated: ${CRUMB_KINDS.join(", ")}.`, max: 80, optional: true },
    breadcrumbs: { type: "integer", description: `How many breadcrumbs, the nearest the error, from 0 to ${CRUMBS_MOST}. ${CRUMBS_MOST} when left out.`, min: 0, max: CRUMBS_MOST, optional: true },
  },
  async run(context, args) {
    const eventId = (args.event ?? "latest").trim();
    if (!EVENT_ID.test(eventId)) throw new NotValid('"event" is not an event id (32 hex characters) or "latest", "oldest" or "recommended".');
    const kinds = kindsOf(args.kinds);
    const { token, issue, sentryId } = await issueNamed(context, args.id);
    const event = await sentry<unknown>(context, token, `/organizations/${SENTRY_ORG}/issues/${sentryId}/events/${eventId.toLowerCase()}/`);
    const { crumbs, total } = crumbsOf(event, kinds, args.breadcrumbs ?? CRUMBS_MOST);
    const facts = eventFacts(event);
    const id = facts.event_id;
    return {
      short_id: said(issue.shortId, 60),
      sentry_id: sentryId,
      ...facts,
      breadcrumbs: crumbs,
      ...(total > crumbs.length ? { breadcrumbs_left_out: total - crumbs.length } : {}),
      sentry_url: id && /^[0-9a-f]{32}$/.test(id) ? `${webUrlOf(sentryId)}events/${id}/` : webUrlOf(sentryId),
    };
  },
});

const USAGE_CATEGORIES = ["error", "span", "transaction", "replay"] as const;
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
const ANALYTICS_GROUPS = { event: "event", platform: "properties.$lib", app_version: "properties.$app_version", release: "properties.$app_build", none: null } as const;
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
    response = await reads.fetch(...posthogRequest(key, path, body, signalOf(context)));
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

// ── The member records' answers ──────────────────────────────────────────────

/** What `metric` answers. The table of the chapters' names is not on the list: an agent sees codes. */
const METRICS = ["pulse", "chapters", "chapter_weeks"] as const satisfies readonly (keyof NamelessLake)[];

const metric = tool({
  name: "metric",
  title: "How chapters use Frapp",
  description:
    "Counts about the chapters in production, made from member records: chapters (each one's size, start, plan, first steps and who can be notified, as of last night), " +
    'chapter_weeks (per chapter, week and kind of act: how many times, by how many people, how many of those are still members, and the most by one, null with fewer than five people; the newest week first, at most 26 weeks; the kind "any" is having done something at all; a chapter of one or two members has none), ' +
    "or pulse (when the counts were made, the newest record, and whether any are missing: read it first). A chapter is a code, and nobody is in it. A council's own events aren't counted yet, so a low number or a 0 in one (`kind` in chapters is council) doesn't mean that nobody did anything. The chapters and their weeks are counted once a night (`night`), and an answer is kept for an hour.",
  writes: false,
  bounded: true,
  input: {
    answer: { type: "string", description: "Which answer: pulse, chapters or chapter_weeks.", enum: METRICS },
    chapter: { type: "string", description: "Only this chapter, by its code (chapters, chapter_weeks).", max: 80, optional: true },
  },
  async run(context, args) {
    if (args.answer === "pulse" && args.chapter !== undefined) throw new NotValid("pulse is about every chapter at once: leave chapter out.");
    // The read itself goes on and is kept, so the next call finds it done.
    const slow = new Promise<never>((_, reject) =>
      signalOf(context).addEventListener("abort", () => reject(new ReadRefused("BigQuery is slow. Ask again in 10 seconds.", "too_slow")), { once: true }),
    );
    let rows: readonly object[];
    try {
      rows = (await Promise.race([(context.reads as NonNullable<ToolContext["reads"]>).lake(), slow]))[args.answer];
    } catch (error) {
      if (error instanceof ReadRefused) throw error;
      if (error instanceof LakeNotReady) throw new ReadRefused("The member records' tables don't exist yet, or the console can't open them. Nothing was read.", "lake_not_ready");
      throw new ReadRefused("BigQuery could not be read. Nothing was read.", "bigquery_unreachable");
    }
    const shown = capped(args.chapter === undefined ? rows : rows.filter((row) => (row as { chapter?: string }).chapter === args.chapter));
    return { answer: args.answer, rows: shown.rows, ...(shown.more ? { more: true } : {}) };
  },
});

// ── The console's own records ────────────────────────────────────────────────

const RECORDS = ["audit", "meter", "starts", "slow_queries"] as const;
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

export const READ_TOOLS: Tool[] = [sentryError, sentryEvents, sentryEvent, sentryUsage, analyticsQuery, metric, consoleRecords];

/** Each read tool's family, for the call log (tools-calls.ts), which shows no switched-off family's answers. */
export const READ_FAMILY_OF: ReadonlyMap<string, ReadFamily> = new Map(READ_TOOLS.flatMap((one) => (one.family ? [[one.name, one.family] as [string, ReadFamily]] : [])));
