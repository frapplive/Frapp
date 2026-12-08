/**
 * The one table of the pages that have moved to React (#7174, step 2), and
 * what each reads. The server imports it to decide which addresses get the
 * shell page (src/http/server.ts) and the browser to decide which links
 * navigate in the app (link.tsx), so the two cannot disagree. Every other
 * address of the console is still a server page and is a full load.
 *
 * Nothing here touches the DOM or imports anything: the server bundles this
 * file, and lint holds it to the server's no-DOM rule (eslint.config.mjs).
 */

/** The element the shell page holds for the app (src/http/app-shell.ts writes it, main.tsx mounts into it). */
export const APP_ROOT_ID = "app";

/** One JSON read: its cache key, its address, and the live areas (src/changes.ts) that make it stale. */
export interface Read {
  key: readonly string[];
  url: string;
  areas: readonly string[];
}

/** The state symbols the server draws with (src/http/pages.ts `Symbol`), as the browser's kit names them. */
export type StatusSymbol = "ok" | "wt" | "bad" | "run" | "hand" | "idle" | "dr" | "mg" | "off";

/** One running agent, as the sidebar lists it. */
interface ShellAgent {
  id: string;
  label: string;
  on: string;
  words: string;
  symbol: StatusSymbol;
  needsPerson: boolean;
}

/** `GET /shell.json`: who is signed in, the sidebar's counts, and the running agents. */
export interface ShellData {
  login: string;
  /** What waits on this person (#7180): open cards they may answer, and the steps only their hands can do. */
  inbox: number;
  /** Starts waiting for a slot. */
  queue: number;
  /** Pull requests ready to merge. */
  pulls: number;
  /** True while an incident is open. */
  incident: boolean;
  agents: readonly ShellAgent[];
  moreAgents: number;
}

/** `GET /find.json`: every word a row shows comes from the server, so no state word is typed in the browser. */
export interface FindData {
  results: readonly { number: number; title: string; pull: boolean; word: string; symbol: StatusSymbol; href: string }[];
}

/** The Queue page's address (#7179). Its read is the same address with `.json`. */
export const QUEUE_PATH = "/queue";

/** `GET /queue.json`: the starts that hold a slot, and the line under them. Every word a tile or a row says comes from the server. */
export interface QueueData {
  /** How many agents run at once: the Settings page's "At a time". One tile per slot. */
  atATime: number;
  /** True for the owner, who alone reorders the line. */
  owner: boolean;
  running: readonly {
    start: number;
    /** The row of the line it was started from: what `?row=` names. */
    row: number | null;
    kind: string;
    issue: number | null;
    title: string | null;
    issueHref: string | null;
    account: string;
    words: string;
    symbol: StatusSymbol;
    /** One line saying why it is stuck or paused; null for a tile doing what it should (#7353). */
    reason: string | null;
    /** What this reader may press on it: Release on a stuck tile, for its asker or the owner. Never on one that is working. */
    actions: readonly "release"[];
    /** When its session last called the console, as ISO 8601; null while none has. */
    lastSeenAt: string | null;
    /** Its agent's page, once a session is tied to it; null until then. */
    agentHref: string | null;
  }[];
  line: readonly {
    id: number;
    kind: string;
    issue: number | null;
    title: string | null;
    /** The account named, or the words for none named. */
    account: string;
    by: string;
    words: string;
    symbol: StatusSymbol;
    mayMove: boolean;
    mayRemove: boolean;
    /** The owner's "Start now", in the row's ⋮ menu: on a row that waits, never on a hold or a yes still owed (#7353). */
    mayStartNow: boolean;
    /** What "Start now" asks first when the row waits on an issue that has not closed; null when it starts at once. */
    confirm: string | null;
    /** "Build it" on a build waiting for its plan's yes, for whoever may answer that plan's card (#7353). */
    mayBuild: boolean;
    /** Its issue's page, or its card in the Inbox while it waits for a yes. */
    href: string | null;
  }[];
}

/** The Queue's read. The line announces "agents" and "plans" (src/queue.ts); a slot frees when a pull request or an issue changes. */
export const QUEUE_READ: Read = { key: ["queue"], url: `${QUEUE_PATH}.json`, areas: ["agents", "plans", "pulls", "issues"] };

/** Health's address (#7183). Its tabs are addresses under it, each a React page (#7184). */
export const HEALTH_PATH = "/health";

/** Health's tabs, in order, with where each lives. One list, so the server's frame for the key dialogs (src/http/health-pages.ts) and the React pages draw the same row. */
export const UPTIME_PATH = `${HEALTH_PATH}/uptime`;
export const SPEED_PATH = `${HEALTH_PATH}/speed`;
export const ERRORS_PATH = `${HEALTH_PATH}/errors`;
export const DEPLOYS_PATH = `${HEALTH_PATH}/deploys`;
/** Health › Agents: the one home of the Claude accounts' rows (#7183). */
export const AGENTS_PATH = `${HEALTH_PATH}/agents`;
export const HEALTH_TABS: readonly { label: string; to: string }[] = [
  { label: "Overview", to: HEALTH_PATH },
  { label: "Uptime", to: UPTIME_PATH },
  { label: "Speed", to: SPEED_PATH },
  { label: "Errors", to: ERRORS_PATH },
  { label: "Deploys", to: DEPLOYS_PATH },
  { label: "Agents", to: AGENTS_PATH },
];

/** A press or a link a line ends with. `outside` opens another site. */
export interface LineAction {
  label: string;
  href: string;
  outside: boolean;
}

/** One line of what the console knows of itself: its state, what it is, and what it says. */
export interface HealthLine {
  symbol: StatusSymbol;
  word: string;
  label: string;
  value: string;
  /** Where the value's words lead, when they do. */
  href: string | null;
  /** A share drawn as a bar under the value: the manager's spend against its cap. */
  meter: { used: number; of: number; said: string } | null;
  actions: readonly LineAction[];
}

/** What an incident's row ends with (#7059): the press, the words for an investigation under way or someone else's, the finding's link, or nothing. */
export type IncidentAction = { kind: "press" } | { kind: "words"; words: string } | { kind: "link"; label: string; href: string } | null;

/** `GET /health.json`: Overview. Every word is the server's. */
export interface HealthData {
  /** Each domain's state from its newest checks, in Uptime's order. */
  domains: readonly { key: string; name: string; symbol: StatusSymbol; word: string; ms: string | null; href: string }[];
  /** The open incidents, or null while GitHub has not been read. */
  incidents:
    | readonly {
        number: number;
        title: string;
        href: string;
        outside: boolean;
        detail: string;
        symbol: StatusSymbol;
        word: string;
        investigate: IncidentAction;
      }[]
    | null;
  /** The console's own state, the worst of its lines', and the lines. */
  console: { symbol: StatusSymbol; word: string; lines: readonly HealthLine[] };
  /** The checks on main, or null when no run was found or GitHub was not read. */
  checks: HealthLine | null;
  /** One line for each account that is not Ready (Health › Agents has them all). */
  accounts: readonly { label: string; person: string; symbol: StatusSymbol; word: string }[];
  /** When GitHub was last read, and why the newest read failed when it did. */
  synced: string;
  /** Said while GitHub has never been read: the incidents and the checks on main are not known, which is not the same as none. */
  unread: string | null;
}

/** `GET /health/uptime.json`: each domain's 30 days. */
export interface UptimeData {
  rows: readonly {
    key: string;
    name: string;
    cadence: string;
    symbol: StatusSymbol;
    word: string;
    /** "99.9%", or the words for no data. */
    share: string;
    /** The newest round trip, "212 ms"; null with none. */
    ms: string | null;
    /** What the target's rule needs said ("Vercel's sign-in wall answering counts as up"); null when nothing does. */
    note: string | null;
    /** Where the person who can put the row right goes, while it needs access: the `[human]` issue. */
    fix: LineAction | null;
    /** One cell a day, oldest first: its level (u0 no data, u1 99.9% or more, u2 99%, u3 less) and what it says. */
    days: readonly { day: string; level: "u0" | "u1" | "u2" | "u3"; said: string }[];
  }[];
  /** The strip's two ends. */
  from: string;
  to: string;
}

/** `GET /health/agents.json`: one row per connected Claude account (src/health.ts writes every word). */
export interface AgentsData {
  accounts: readonly {
    label: string;
    person: string;
    state: "ready" | "out_of_usage" | "not_picking_up" | "needs_setup";
    symbol: StatusSymbol;
    word: string;
    source: string | null;
    reason: string | null;
    setup: LineAction | null;
    hour: string;
    hourWords: string;
    /** When an account out of usage comes back, as ISO 8601: the row counts down to it, after `resetLead`. */
    resetsAt: string | null;
    resetLead: string;
    nextTest: string | null;
    waiting: string | null;
    lost: string | null;
  }[];
}

/** Where Speed's bars come from: the console's own pages, or the app's API (Sentry) or web (Vercel) as the collector kept them (#7111). */
export const SPEED_SOURCES = ["console", "api", "web"] as const;
export type SpeedSource = (typeof SPEED_SOURCES)[number];
export const SPEED_ENVS = ["staging", "production"] as const;
export type SpeedEnv = (typeof SPEED_ENVS)[number];
export const speedSource = (asked: string | null): SpeedSource => SPEED_SOURCES.find((source) => source === asked) ?? "console";
export const speedEnv = (asked: string | null): SpeedEnv => SPEED_ENVS.find((env) => env === asked) ?? "staging";

/** Speed's address for a source and an environment, without the parts that are the default. The console's pages have no environment. */
export function speedHref(source: SpeedSource, env: SpeedEnv = "staging"): string {
  const query = new URLSearchParams();
  if (source !== "console") query.set("source", source);
  if (source !== "console" && env !== "staging") query.set("env", env);
  const search = query.toString();
  return search ? `${SPEED_PATH}?${search}` : SPEED_PATH;
}

/** A switch's one choice: its words, where it leads, and whether it is the one shown. */
export interface SwitchChoice {
  label: string;
  href: string;
  on: boolean;
}

/** One bar on Speed: a page or a route, its median, and what pointing at it says. */
export interface SpeedBar {
  key: string;
  label: string;
  ms: number;
  /** "412 ms": the median as the bar's end says it. */
  said: string;
  /** Over a second: drawn in the bad colour. */
  bad: boolean;
  /** What the tooltip says under the label ("worst 1,204 ms · 12 reads a load · 40 loads"). */
  tip: string;
}

/** `GET /health/speed.json`: one source's bars against the goal, and its median over time. Every word is the server's. */
export interface SpeedData {
  sources: readonly SwitchChoice[];
  /** Staging and Production, for the app's sources; null for the console's own pages. */
  envs: readonly SwitchChoice[] | null;
  /** Small numbers above the bars: the database round trip and the event loop's delay, for the console's own pages. */
  stats: readonly { label: string; value: string }[];
  goalMs: number;
  /** "Goal 300 ms". */
  goal: string;
  bars: readonly SpeedBar[];
  /** The median over time, one point a window, oldest first, with what it covers ("Since the console last started"). */
  line: { title: string; points: readonly { label: string; ms: number }[] };
  /** Why there are no bars, when there are none. */
  empty: string | null;
}

/** Speed's read for an address: its source, and its environment for the app's. Speed is announced with Health's own changes. */
export function speedRead(search: URLSearchParams): Read {
  const source = speedSource(search.get("source"));
  const env = speedEnv(search.get("env"));
  const query = source === "console" ? new URLSearchParams({ source }) : new URLSearchParams({ source, env });
  return { key: ["health", "speed", source, source === "console" ? "" : env], url: `${SPEED_PATH}.json?${query}`, areas: ["health"] };
}

/** What an error's row ends with: the issue that holds it, the press that files it, or why it cannot be filed from here. */
export type ErrorAction = { kind: "issue"; label: string; href: string } | { kind: "file"; label: string } | { kind: "words"; words: string; why: string };

/** `GET /health/errors.json`: Sentry's new errors, newest first. Every word is the server's. */
export interface ErrorsData {
  /** Said instead of the rows: Sentry not connected, or no new errors. Null when there are rows. */
  note: string | null;
  total: number;
  rows: readonly {
    id: string;
    symbol: StatusSymbol;
    word: string;
    title: string;
    /** The error in Sentry: another site. */
    href: string;
    facts: string;
    action: ErrorAction;
  }[];
  /** "Show all 12", while some are not shown; null otherwise. */
  more: { label: string; href: string } | null;
  /** Said under all of them when even "all" is not every one ("The newest 100"). */
  tail: string | null;
}

/** What "File and plan it" tells the page: where the filed issue is, or why it was not filed. */
export type ErrorFiled = { href: string } | { problem: string };

/** Errors' read: the first few, or all of them with `?errors=all`. */
export function errorsRead(search: URLSearchParams): Read {
  const all = search.get("errors") === "all";
  return { key: ["health", "errors", all ? "all" : "first"], url: `${ERRORS_PATH}.json${all ? "?errors=all" : ""}`, areas: ["errors"] };
}

/** `GET /health/deploys.json`: Staging and Production, each with its newest deploys and where each one ran. */
export interface DeploysData {
  envs: readonly {
    key: string;
    name: string;
    deploys: readonly { id: string; symbol: StatusSymbol; word: string; sha: string; when: string; href: string; label: string }[];
    /** Said when no deploy was found. */
    none: string | null;
  }[];
  /** "12 commits waiting on main, not in production", or null for none or not counted. */
  waiting: string | null;
  synced: string;
  /** Said while GitHub has never been read. */
  unread: string | null;
}

export const DEPLOYS_READ: Read = { key: ["health", "deploys"], url: `${DEPLOYS_PATH}.json`, areas: ["health"] };

/** Health's reads. Overview hears the console's own state, Sentry, the copy's incidents and the accounts; Uptime hears its checks. */
export const HEALTH_READ: Read = { key: ["health"], url: `${HEALTH_PATH}.json`, areas: ["health", "errors", "issues", "agents"] };
export const UPTIME_READ: Read = { key: ["health", "uptime"], url: `${UPTIME_PATH}.json`, areas: ["health"] };
export const AGENTS_READ: Read = { key: ["health", "agents"], url: `${AGENTS_PATH}.json`, areas: ["agents", "plans"] };

/** The Inbox's address (#7180), and its page of answered cards. Each read is the same address with `.json`. */
export const INBOX_PATH = "/inbox";
export const ANSWERED_PATH = `${INBOX_PATH}/answered`;

/** One side of a plan's change: its label, and the state it names, if any, as a symbol and that symbol's word. */
interface ChangeSide {
  label: string;
  mark: { symbol: StatusSymbol; word: string } | null;
}

/** One card waiting on the reader, with every word it shows. */
export interface InboxCard {
  id: number;
  issue: number;
  title: string | null;
  issueHref: string;
  /** The headline: what is true after (a plan's outcome), else the card's question. */
  headline: string;
  question: string;
  /** The Claude account that asked. */
  by: string;
  askedAt: string;
  /** Why the recommended option is recommended. */
  reason: string;
  /** Said when a build of it never checked in and the plan waits again (#7087); null otherwise. */
  returned: string | null;
  pull: { number: number; href: string; added: number | null; removed: number | null } | null;
  changes: readonly { what: string; now: ChangeSide; after: ChangeSide }[];
  youWillSee: readonly string[];
  /** The size, as tiles: a number or a short word over what it counts. */
  size: readonly { value: string; word: string }[];
  /** Recommended first. `value` is what the answer sends; `leads` says where a press on it lands. */
  options: readonly { value: number; label: string; effect: string; recommended: boolean; builds: boolean; leads: string }[];
  /** The plan's words as the console's own safe HTML (src/http/markdown.ts); null for a card with no plan. */
  planHtml: string | null;
}

/** One step only the reader's hands can do: an agent waiting on them, a gap only they can grant, or a `[human]` issue of theirs. */
export interface InboxHand {
  key: string;
  title: string;
  detail: string;
  symbol: StatusSymbol;
  word: string;
  /** Where the row leads: the agent's page, or the issue. Null for a gap that names no issue. */
  href: string | null;
  /** The gap a "Granted" press marks, when the reader may; null otherwise. */
  grant: number | null;
}

/** `GET /inbox.json`: only what waits on the reader (#7180). Every word comes from the server. */
export interface InboxData {
  words: { plans: string; decisions: string; hands: string; answered: string };
  plans: readonly InboxCard[];
  decisions: readonly InboxCard[];
  hands: readonly InboxHand[];
  /** How many cards have been answered: the foot's quiet link shows only above zero. */
  answered: number;
}

/** `GET /inbox/answered.json`: the newest answered cards, one row each. */
export interface AnsweredData {
  title: string;
  total: number;
  cards: readonly { id: number; question: string; answer: string; detail: string; issueHref: string }[];
}

/** What an answer or a Granted press tells the Inbox: where to go, what came of it, or why nothing was done. */
export type InboxAnswer = { href: string } | { notice: string } | { problem: string };

/** The Inbox's read: cards, gaps, agents and issues each change what it shows; a pull request changes what an agent waits on. */
export const INBOX_READ: Read = { key: ["inbox"], url: `${INBOX_PATH}.json`, areas: ["cards", "gaps", "plans", "agents", "issues", "pulls"] };
export const ANSWERED_READ: Read = { key: ["inbox", "answered"], url: `${ANSWERED_PATH}.json`, areas: ["cards"] };

/** The Metrics page's address (#7185). Its read is the same address with `.json`. */
export const METRICS_PATH = "/metrics";

/** The periods Metrics offers, in days; the first time it opens, the middle one. */
export const METRIC_PERIODS = [7, 14, 30] as const;
export type MetricPeriod = (typeof METRIC_PERIODS)[number];
export const METRIC_PERIOD_DEFAULT: MetricPeriod = 14;

/** The period an address asks for, or the default for anything else. */
export const periodOf = (asked: string | null): MetricPeriod => METRIC_PERIODS.find((days) => String(days) === asked) ?? METRIC_PERIOD_DEFAULT;

/** A plan in a drop's list: its issue, and the one word for where it stands. */
export interface MetricsPlan {
  plan: number;
  issue: number;
  title: string | null;
  word: string;
  href: string;
}

/** Where some of a step's plans went instead of the next step: its reason, and those plans. */
export interface MetricsDrop {
  /** What `?drop=` names, with its step: `built.ended_without_pull:closed`. */
  key: string;
  word: string;
  plans: readonly MetricsPlan[];
}

/** `GET /metrics.json`: one funnel and one usage chart for a period and an account. Every word a bar, a drop or a row says comes from the server. */
export interface MetricsData {
  days: MetricPeriod;
  /** The filter's choices: each period in words ("7 days"), and every account seen in the period. */
  periods: readonly { days: MetricPeriod; words: string }[];
  account: string | null;
  accounts: readonly string[];
  /** The funnel, Plans to Merged; empty when no plan was posted in the period. Each step's drops are the plans that got no further. */
  steps: readonly { key: string; word: string; count: number; drops: readonly MetricsDrop[] }[];
  /** Hours at work and starts by day, one series per account; no series when nothing ran. */
  usage: {
    series: readonly string[];
    points: readonly { label: string; hours: Readonly<Record<string, number>>; starts: Readonly<Record<string, number>> }[];
  };
}

/** Metrics' address for a period, an account and an open drop, without the parts that are the default. */
export function metricsHref({ days = METRIC_PERIOD_DEFAULT, account = null, drop = null, show = null }: { days?: number; account?: string | null; drop?: string | null; show?: string | null }): string {
  const query = new URLSearchParams();
  if (days !== METRIC_PERIOD_DEFAULT) query.set("days", String(days));
  if (account) query.set("account", account);
  if (show) query.set("show", show);
  if (drop) query.set("drop", drop);
  const search = query.toString();
  return search ? `${METRICS_PATH}?${search}` : METRICS_PATH;
}

/**
 * Metrics' read for an address: its period and account. A drop and the chart's tab are drawn from the same answer, so
 * they are not in it. The funnel changes when a journey is written (src/journeys.ts announces "journeys" once it has
 * caught up with a plan, card or pull request), and the usage chart when an agent starts or calls ("agents").
 */
export function metricsRead(search: URLSearchParams): Read {
  const days = periodOf(search.get("days"));
  const account = (search.get("account") ?? "").trim().slice(0, 100);
  const query = new URLSearchParams({ days: String(days) });
  if (account) query.set("account", account);
  return { key: ["metrics", String(days), account], url: `${METRICS_PATH}.json?${query}`, areas: ["journeys", "agents"] };
}

const FIND_KINDS = ["all", "issues", "pulls"] as const;
export type FindKind = (typeof FIND_KINDS)[number];
export const findKind = (asked: string | null): FindKind => FIND_KINDS.find((kind) => kind === asked) ?? "all";

/** Find's address for a question and a kind, without the parts that are the default. */
export function findHref(text: string, kind: FindKind = "all"): string {
  const query = new URLSearchParams();
  if (text.trim()) query.set("q", text.trim());
  if (kind !== "all") query.set("kind", kind);
  const search = query.toString();
  return search ? `/find?${search}` : "/find";
}

/** Find's read for an address's query: the question and the kind. */
export function findRead(search: URLSearchParams): Read {
  const text = (search.get("q") ?? "").trim();
  const kind = findKind(search.get("kind"));
  return { key: ["find", text, kind], url: `/find.json?${new URLSearchParams({ q: text, kind })}`, areas: ["issues", "pulls"] };
}

export interface MovedRoute {
  id: "find" | "queue" | "metrics" | "inbox" | "answered" | "health" | "health-uptime" | "health-agents" | "health-speed" | "health-errors" | "health-deploys";
  /** `/find`, or with a named part: `/things/:number`. */
  path: string;
  /** What the page reads, from its address's query. */
  read(search: URLSearchParams): Read;
}

/** The sidebar's read, on every React page. It listens to what the old sidebar did (src/http/pages.ts `SIDEBAR_AREAS`), and to plans for the queue's count. */
export const SHELL_READ: Read = { key: ["shell"], url: "/shell.json", areas: ["agents", "cards", "gaps", "stalls", "talk", "issues", "plans"] };

export const ROUTES: readonly MovedRoute[] = [
  {
    id: "find",
    path: "/find",
    read: findRead,
  },
  {
    id: "queue",
    path: QUEUE_PATH,
    read: () => QUEUE_READ,
  },
  {
    id: "metrics",
    path: METRICS_PATH,
    read: metricsRead,
  },
  {
    id: "inbox",
    path: INBOX_PATH,
    read: () => INBOX_READ,
  },
  {
    id: "answered",
    path: ANSWERED_PATH,
    read: () => ANSWERED_READ,
  },
  { id: "health", path: HEALTH_PATH, read: () => HEALTH_READ },
  { id: "health-uptime", path: UPTIME_PATH, read: () => UPTIME_READ },
  { id: "health-agents", path: AGENTS_PATH, read: () => AGENTS_READ },
  { id: "health-speed", path: SPEED_PATH, read: speedRead },
  { id: "health-errors", path: ERRORS_PATH, read: errorsRead },
  { id: "health-deploys", path: DEPLOYS_PATH, read: () => DEPLOYS_READ },
];

const matches = (pattern: string, path: string) => {
  const want = pattern.split("/");
  const got = path.split("/");
  return want.length === got.length && want.every((part, index) => (part.startsWith(":") ? Boolean(got[index]) : part === got[index]));
};

/** The moved page at a path, or null when the path is still the server's. */
export const movedRoute = (path: string): MovedRoute | null => ROUTES.find((route) => matches(route.path, path)) ?? null;

/** Every area a React page can listen to: what the browser asks the live stream for. */
export const LIVE_AREAS: readonly string[] = [...new Set([...SHELL_READ.areas, ...ROUTES.flatMap((route) => route.read(new URLSearchParams()).areas)])];
