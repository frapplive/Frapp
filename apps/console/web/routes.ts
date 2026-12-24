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

/**
 * One JSON read: its cache key, its address, and the facts (src/changes.ts
 * `Fact`) whose change makes it stale: the lists it shows ("issues"), and
 * the one issue it is about when it is (`issue:N`). A comment names only its
 * issue, so a list read is not refetched for one (#7186).
 */
export interface Read {
  key: readonly string[];
  url: string;
  facts: readonly string[];
  /**
   * True for the read of one item (an agent, a lesson, a call): moving to another item never draws the last one's data
   * while the next one's is on its way (#7665), where a list keeps its rows on screen while a filter is read.
   */
  item?: boolean;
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
  /** What waits on this person (#7420, #7600): the rows Work's Needs you draws for them, the console's one "you are needed" number. */
  work: number;
  /** True while an incident is open. */
  incident: boolean;
  agents: readonly ShellAgent[];
  moreAgents: number;
}

/** `GET /find.json`: every word a row shows comes from the server, so no state word is typed in the browser. */
export interface FindData {
  results: readonly { number: number; title: string; pull: boolean; word: string; symbol: StatusSymbol; href: string }[];
}

/** The Work page's address (#7420): Queue and Pull requests in one. Its read is the same address with `.json`. */
export const WORK_PATH = "/work";
/** Where a row of the line, or the start it became, is on the Work page: what a start, a yes or a fix lands on. */
export const workRowHref = (row: number): string => `${WORK_PATH}#row-${row}`;
/** An issue's row on the Work page: where its plan is reviewed (#7420). */
export const workIssueHref = (issue: number): string => `${WORK_PATH}#issue-${issue}`;

/**
 * The Work page's sections, in order: what needs the reader first, then what moves on its own, then Done today, folded
 * (Paul, 2026-12-12, #7778: "I think need me … should probably live above the ones running").
 * Paul, 2026-12-11, #7646: "Running and Up Next should live at the top now, and Needs You should live below that".
 * Changed in #7778 by pdcarlson, 2026-12-12: Needs you held 107 rows then and about 10 now, so it fits at the top.
 */
export const WORK_SECTIONS = ["needs_you", "running", "up_next", "done"] as const;
export type WorkSection = (typeof WORK_SECTIONS)[number];

/**
 * A row's left symbol (#7420): a plan document until a pull request exists, then the pull request's own GitHub-style icon
 * (open green, draft grey, conflict or failing red, in the merge queue amber, merged purple), and a clock while an agent works.
 */
export type WorkSymbol = "plan" | "pr_open" | "pr_draft" | "pr_bad" | "pr_queue" | "pr_merged" | "agent";

/** One stop of a row's track: done, the one it is on now (a ring), waiting on the reader (solid), broken, or still ahead. */
export type StopState = "done" | "now" | "yours" | "broken" | "ahead";
export const TRACK_STOPS = ["Plan", "Yes", "Build", "PR", "Checks", "Merged"] as const;
export type TrackStop = (typeof TRACK_STOPS)[number];
export interface WorkStop {
  name: TrackStop;
  state: StopState;
}

/** What a row's ⋮ menu holds for this reader, and whether its grip reorders it. */
export interface WorkMenu {
  move: boolean;
  startNow: boolean;
  /** What "Start now" asks first when the row waits on an issue that has not closed; null when it starts at once. */
  confirm: string | null;
  remove: boolean;
  /** Release on a stuck start, for its asker or the owner. */
  release: boolean;
  /** "Move to another account" on a build paused at its account's limit (#7732), for its asker or the owner: the account it is paused in, by its name and its person. Absent or null otherwise. */
  moveAccount?: { account: string; person: string | null } | null;
}

/**
 * The one button a row has, only when it needs the reader: Review opens the plan's card inside the row, Build answers a
 * plan's card with its building option (`/queue/:row/build`), Fix starts a fix at once, and Merge opens the pull request on
 * GitHub in a new tab. Since the Inbox folded into Work (#7600): Answer opens an agent's question inside the row, Granted
 * marks a missing thing put right (`GRANTED_PATH`, every gap of the group the reader may grant), Restart gives a stuck
 * claim back and lines up a fresh plan (`stallRestartPath`), Give back gives a stuck claim back to the board
 * (`stallReleasePath`, #7646), and Open leads where its label says (an agent's page).
 */
export type WorkButton =
  | { kind: "review"; card: DecisionCard }
  | { kind: "answer"; card: DecisionCard }
  | { kind: "build"; row: number }
  | { kind: "fix"; pull: number; press: FixPress }
  | { kind: "grant"; gaps: readonly number[] }
  | { kind: "merge"; href: string }
  | { kind: "restart"; issue: number }
  | { kind: "give_back"; issue: number }
  | { kind: "open"; label: string; href: string }
  | null;

/** Something else a row waits on, drawn as a small chip: its number, its title on hover, and where it opens. */
export interface WorkChip {
  number: number;
  title: string;
  href: string;
}

/**
 * What a running row draws (#7467; Paul, 2026-12-10, picked as drawn on the top bar and running rows page): the mark on
 * its left that moves while it works, its state in a word, how far along its plan it is, its pull request's checks, and
 * when one its account's limit paused carries on.
 */
export interface WorkRun {
  /**
   * The mark: a turning ring while it builds or fixes, a slower green one while its pull request's checks run, a pause mark
   * at its account's limit, a soft pulse while it plans, a still ring before its session reaches the console, a red ring
   * for a stuck start (its words say which: no activity, not picked up, did not check in), and a still dot for a pull
   * request no agent is on.
   */
  mark: "build" | "checks" | "paused" | "plan" | "starting" | "stuck" | "still";
  /** "Building", "Checks running", "Paused at Burner Account's limit", "Planning", "Starting". */
  word: string;
  /** Which part of its plan it said it is on; null until it says. */
  step: { at: number; of: number; name: string | null } | null;
  /** "Burner Account · 70 min"; null for a pull request no agent is on. */
  where: string | null;
  /** When it carries on (its account's reset, ISO 8601) while its account's limit pauses it; null otherwise. Said in the reader's own time, as the bar's meters are. */
  continuesAt: string | null;
  /** Its pull request's checks, once GitHub has some; null before. */
  checks: { passed: number; total: number; running: number; failed: number } | null;
}

/** One piece of work: an issue with its plan, its start and its pull request together, or a pull request or a start alone. */
export interface WorkRow {
  key: string;
  /** The issue, or the pull request for a row that is one alone; null for a start that names none. */
  number: number | null;
  title: string;
  /** Its page in the console. */
  href: string | null;
  symbol: WorkSymbol;
  /**
   * On a row that is no piece of work (#7600: an agent's question, an agent waiting, a missing thing, a stuck claim, an
   * answer given today): the status symbol and its word it is drawn with in place of `symbol`, and it has no track. On a
   * piece of work that is stuck (#7646): the red Stuck mark in place of `symbol`, its track still drawn. Null otherwise.
   */
  mark: { symbol: StatusSymbol; word: string } | null;
  /** The symbol's word: the row's state in a few words. */
  word: string;
  /** One quiet line: its kind, account, what it waits on, who asked. */
  detail: string;
  track: readonly WorkStop[];
  /** The track in words, for a screen reader: "Plan done, Yes done, Build now, PR ahead, …". */
  trackWords: string;
  button: WorkButton;
  /** What came of a press on it (#7182), said in its button's place while it is open, beside the button once it ended. */
  chip: PressChip | null;
  /** Its place in line, numbered on Up next; null elsewhere. */
  place: number | null;
  /** The row of the line it is, or was started from: what `#row-N` and a reorder name. */
  row: number | null;
  /** The start that holds a slot for it, which Release frees. */
  start: number | null;
  pull: { number: number; href: string; githubHref: string } | null;
  /** The page of the agent at work on it, once a session is tied to its start; null until then. */
  agentHref: string | null;
  menu: WorkMenu;
  /** The row it hangs under: the one it waits on, when that one is in the same section. Null when it hangs under none. */
  parent: string | null;
  /** The rest it waits on, as chips. */
  chips: readonly WorkChip[];
  /** What it draws while it runs; null outside Running. */
  run: WorkRun | null;
  /** On a card answered from a chat (#7019): what the person said there, as a link to their message or their words. */
  said?: { href: string } | { words: string };
  /**
   * A step whose build started, or waits in line, on an epic's go (#7017): "Started on pdcarlson's go of #6440", and
   * whether this reader may Hold it (the go's giver or the owner, while it has no pull request). Null for any other row.
   */
  go: { words: string; card: number; hold: boolean } | null;
}

export interface WorkSectionData {
  key: WorkSection;
  title: string;
  /** What the section says when it holds no row. */
  empty: string;
  /** Done today starts folded. */
  folded: boolean;
  rows: readonly WorkRow[];
}

/** `GET /work.json`: every row with every word it shows (#7420). */
export interface WorkData {
  /** How many agents run at once (Settings' "At a time"): one slot dot each. */
  atATime: number;
  /** How many starts hold a slot now: the filled dots. */
  running: number;
  owner: boolean;
  /**
   * "Start N builds" over Needs you (#7017): the plans' cards this reader may answer whose recommended option builds, each
   * answered with that option as their own pick. Null when fewer than two: one row has its own button.
   */
  startAll: { count: number; cards: readonly number[]; label: string; /** Said beside the button when a yes it gives is an epic's go. */ note: string | null } | null;
  /** Its sections in order; Needs you only when it holds a row (Paul, 2026-12-10: "If nothing needs me, then there shouldn't be a needs me thing"). */
  sections: readonly WorkSectionData[];
  /** "Copied from GitHub 3m ago", or that it never was. */
  synced: string;
}

/** Start all over Work's Needs you (#7017): one POST naming the cards it answers (`cards`, comma separated). */
export const START_ALL_PATH = "/queue/build-all";

/** The Work read: a start, a plan, a card, a pull request or an issue each change a row. */
export const WORK_READ: Read = { key: ["work"], url: `${WORK_PATH}.json`, facts: ["agents", "plans", "pulls", "issues", "cards", "gaps", "stalls"] };

/** Health's address (#7183). Its tabs are addresses under it, each a React page (#7184). */
export const HEALTH_PATH = "/health";

/** Health's tabs, in order, with where each lives. */
export const UPTIME_PATH = `${HEALTH_PATH}/uptime`;
export const SPEED_PATH = `${HEALTH_PATH}/speed`;
export const ERRORS_PATH = `${HEALTH_PATH}/errors`;
const DEPLOYS_PATH = `${HEALTH_PATH}/deploys`;
/** Health › Agents: the one home of the Claude accounts' rows (#7183). */
export const AGENTS_PATH = `${HEALTH_PATH}/agents`;
/** Connect, Reconnect and Disconnect an account's usage meter (#7467): one POST with its step (src/http/meter-connect-http.ts). */
export const METER_CONNECT_PATH = `${AGENTS_PATH}/connect`;
/** One account's usage history (src/http/server.ts, `UsageHistory`). */
export const USAGE_HISTORY_PATH = `${AGENTS_PATH}/usage.json`;
/** Its answers: the sign-in link, done (with who signed in, and a problem when the meter did not answer), or why not. */
export type MeterConnectAnswer = { link: string } | { done: true; email?: string | null; problem?: string } | { problem: string };
/** Health › Access (#7600): what agents could not reach and went on without, one row per missing thing. */
export const ACCESS_PATH = `${HEALTH_PATH}/access`;
export const HEALTH_TABS: readonly { label: string; to: string }[] = [
  { label: "Overview", to: HEALTH_PATH },
  { label: "Uptime", to: UPTIME_PATH },
  { label: "Speed", to: SPEED_PATH },
  { label: "Errors", to: ERRORS_PATH },
  { label: "Deploys", to: DEPLOYS_PATH },
  { label: "Agents", to: AGENTS_PATH },
  { label: "Access", to: ACCESS_PATH },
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
    /** The row's one line (#7467 step 3): "Ready", "Full until …", "Sign-in ended · read 3 h ago", "Usage not connected", "Starts not taken", and its 5-hour room
     * (pacing.ts): "Room for 2 more builds", "Room for plans and fixes", "Room: its window resets in 12 min", "No room for another · next room about 3:48 PM". */
    word: string;
    /** The name's hover: where the state came from, when the meter was read, the model its agents run on. */
    about: string;
    reason: string | null;
    /** The agents running in it, paused ones too: "5 agents". */
    running: string;
    /** The model its newest agent said it runs on ("Opus 5.5"), null when none has (#7129). */
    model: string | null;
    /** Its own usage meter (#7467): the 5-hour window and the week, each with its percent, reset and where new starts stop. */
    meter: {
      state: "on" | "stale" | "none";
      /** When it was read, ISO 8601; null when never. */
      readAt: string | null;
      windows: readonly {
        name: string;
        percent: number | null;
        resetsAt: string | null;
        /** False for a 5-hour window that is not running (no use since its last reset). */
        running: boolean;
        stop: number;
        /** What its running agents still need of it before it resets, in percent (pacing.ts); 0 for the week or when not paced. */
        needed: number;
        /** The room left for more under the stop line, in percent, drawn only on a paced 5-hour window; else 0. */
        room: number;
      }[];
    };
    /** The row's one action, in a column of its own, only when something needs a press, and only for its own person. */
    action: { kind: "setup"; label: string; href: string; outside: boolean } | { kind: "connect" } | { kind: "reconnect" } | { kind: "test" } | null;
    /** What its ⋯ holds: Test now, the usage sign-in, its usage history, and the pages it leads to (marked as leaving). */
    menu: {
      test: boolean;
      /** Show usage, when a setup step is the row's action. */
      connect: boolean;
      reconnect: boolean;
      disconnect: boolean;
      history: boolean;
      /** Starting agents' address, for its own person; null for anyone else. */
      starting: string | null;
      /** "2 starts waiting in line" and the Work page's address; null when none. */
      waiting: { words: string; href: string } | null;
    };
  }[];
}

/** `GET /health/agents/usage.json?label=…&person=…`: one account's usage over the last 14 days, oldest first (#7467). */
export interface UsageHistory {
  label: string;
  points: readonly { at: string; session: number; weekly: number }[];
  stops: { session: number; weekly: number };
}

/** Where Speed's bars come from: the console's own pages, or the app's API (Sentry) or web (Vercel) as the collector kept them (#7111). */
/** Web first and the default (#7464): Speed opens on what members wait for, not on the console's own pages. */
export const SPEED_SOURCES = ["web", "api", "console"] as const;
export type SpeedSource = (typeof SPEED_SOURCES)[number];
export const SPEED_ENVS = ["staging", "production"] as const;
export type SpeedEnv = (typeof SPEED_ENVS)[number];
export const speedSource = (asked: string | null): SpeedSource => SPEED_SOURCES.find((source) => source === asked) ?? "web";
export const speedEnv = (asked: string | null): SpeedEnv => SPEED_ENVS.find((env) => env === asked) ?? "staging";
/** The spans the API's own record is read over (#7512): the last 24 hours by default, or the last 7 days. */
export const SPEED_RANGES = ["24h", "7d"] as const;
export type SpeedRange = (typeof SPEED_RANGES)[number];
export const speedRange = (asked: string | null): SpeedRange => SPEED_RANGES.find((range) => range === asked) ?? "24h";

/** Speed's address for a source and an environment, without the parts that are the default. The console's pages have no environment. */
export function speedHref(source: SpeedSource, env: SpeedEnv = "staging", range: SpeedRange = "24h"): string {
  const query = new URLSearchParams();
  if (source !== "web") query.set("source", source);
  if (source !== "console" && env !== "staging") query.set("env", env);
  if (source === "api" && range !== "24h") query.set("range", range);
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
  /** The slowest 5%, drawn behind the median as a paler bar; null where it is not known or not drawn (the console's pages). */
  slowMs: number | null;
}

/** A chart of bars with its title, what it times, and the key's words when each bar also has its slowest 5%. */
export interface SpeedBars {
  title: string;
  /** What the bars time, in the glossary's words; null for the console's own pages. */
  note: string | null;
  /** ["Median", "Slowest 5%"] when the bars carry both. */
  legend: readonly [string, string] | null;
  bars: readonly SpeedBar[];
}

/**
 * The API's own record of every request (#7512), on Speed › API: what the recorder inside the API counted, exactly. Every
 * word and number is the server's.
 */
export interface ApiRecordView {
  title: string;
  /** What it counts, in the glossary's words. */
  note: string;
  /** Last 24 hours and Last 7 days. */
  ranges: readonly SwitchChoice[];
  /** Requests, failed, cold starts, last report. */
  stats: readonly { label: string; value: string }[];
  /** Why there is nothing to draw, when there is nothing. */
  empty: string | null;
  /** Where the time went, per request, for the routes that took the most: one segment a part, in `legend`'s order. */
  split: { title: string; note: string; legend: readonly string[]; bars: readonly (SpeedBar & { parts: readonly number[] })[] };
  /** The routes, most of the API's time first; each cell already in words. */
  routes: { title: string; note: string; columns: readonly string[]; rows: readonly { key: string; route: string; href: string | null; cells: readonly string[]; hot: boolean }[] };
  /** Who called: each app and version, with calls from hidden tabs flagged. */
  callers: { title: string; note: string; columns: readonly string[]; rows: readonly { key: string; cells: readonly string[]; flag: string | null }[] };
}

/** One small chart of the load, on the shared time axis: every chart of the load has the same steps in the same order. */
export interface LoadChart {
  key: string;
  title: string;
  kind: "bar" | "line";
  series: string;
  /** Said after each number: "%" for the CPU. */
  suffix: string;
  points: readonly { label: string; value: number; said: readonly string[] }[];
}

/**
 * Load beside speed (#7513), on Speed › API under the API's own record and on its span: the API's requests, CPU,
 * Cloud Run's slowest 5% and its instances on one time axis, a plain verdict on whether busy-hour slowness matches its
 * CPU, and the database's costliest statements. Every word and number is the server's.
 */
export interface ApiLoadView {
  title: string;
  note: string;
  /** Each source the console may not read yet, or whose last read failed, with the owner's step where there is one. */
  needs: readonly { key: string; words: string; action: LineAction | null }[];
  /** One plain sentence: does busy-hour slowness match CPU near 100%, or too little to say. */
  verdict: string;
  /** What the verdict's words mean: a slow hour, the quiet hours, near 100%. */
  verdictNote: string;
  stats: readonly { label: string; value: string }[];
  /** Nothing to draw, and why; the charts are empty then. */
  empty: string | null;
  charts: readonly LoadChart[];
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
  /**
   * What members wait for (#7464), first on the tab for the app's sources: web page load and screen change, phone app
   * open and screen change, from Sentry. `empty` says why there is nothing. Null for the console's own pages.
   */
  members: (SpeedBars & { empty: string | null }) | null;
  /** The pages' or routes' bars. */
  routes: SpeedBars;
  /**
   * The median over time, one point a window or bucket, oldest first, with what it covers. `note` says why there is
   * no line when too few windows had enough calls to mean anything.
   */
  line: { title: string; points: readonly { label: string; ms: number }[]; note: string | null };
  /** Why there are no bars, when there are none; or, over the last figures read, that the source is not reading for want of a key. */
  empty: string | null;
  /** The owner's press under `empty` when the source's key is missing ("Connect Vercel", #7401); null otherwise. */
  emptyAction: LineAction | null;
  /**
   * How long opening each console page took in people's browsers (#7665): click to content, its median with its slowest
   * 5% behind it, a full load, a first open and a repeat open apart. Only for the console's own pages; null otherwise.
   */
  opens: (SpeedBars & { empty: string | null }) | null;
  /** The API's own record (#7512), first on Speed › API; null for the other sources. */
  recorded: ApiRecordView | null;
  /** Load beside speed (#7513), after the API's own record; null for the other sources. */
  load: ApiLoadView | null;
}

/**
 * How a page was opened, as the browser measures it (web/opens.ts, #7665): a full load of the address (`load`), or a
 * click in the app whose read was not kept yet (`first`) or already was (`repeat`).
 */
export const OPEN_KINDS = ["load", "first", "repeat"] as const;
export type OpenKind = (typeof OPEN_KINDS)[number];
/** Where the browser sends what it measured: a form of `opens` (JSON, at most 20) and the session's token. */
export const OPENS_PATH = "/speed/opens";

/** Speed's read for an address: its source, and its environment for the app's. Speed is announced with Health's own changes. */
export function speedRead(search: URLSearchParams): Read {
  const source = speedSource(search.get("source"));
  const env = speedEnv(search.get("env"));
  const range = speedRange(search.get("range"));
  const query = source === "console" ? new URLSearchParams({ source }) : new URLSearchParams(source === "api" ? { source, env, range } : { source, env });
  const key = ["health", "speed", source, source === "console" ? "" : env];
  return { key: source === "api" ? [...key, range] : key, url: `${SPEED_PATH}.json?${query}`, facts: ["health"] };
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
  return { key: ["health", "errors", all ? "all" : "first"], url: `${ERRORS_PATH}.json${all ? "?errors=all" : ""}`, facts: ["errors"] };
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

export const DEPLOYS_READ: Read = { key: ["health", "deploys"], url: `${DEPLOYS_PATH}.json`, facts: ["health"] };

/** Health's reads. Overview hears the console's own state, Sentry, the copy's incidents and the accounts; Uptime hears its checks. */
export const HEALTH_READ: Read = { key: ["health"], url: `${HEALTH_PATH}.json`, facts: ["health", "errors", "issues", "agents"] };
export const UPTIME_READ: Read = { key: ["health", "uptime"], url: `${UPTIME_PATH}.json`, facts: ["health"] };
export const AGENTS_READ: Read = { key: ["health", "agents"], url: `${AGENTS_PATH}.json`, facts: ["agents", "plans"] };

/** One row of Health › Access: a missing thing, however many accounts hit it, and where it is put right. */
export interface AccessRow {
  /** Its anchor (src/gaps.ts `gapGroupKey`): Starting agents links a gap here. */
  key: string;
  title: string;
  detail: string;
  /** Where it is put right (src/gaps.ts `fixPlace`). */
  place: string;
  /** The issue it was needed for, when one was named. */
  href: string | null;
  /** The gaps Granted marks: the ones the reader may grant. Empty when they may grant none, and then there is no button. */
  grant: readonly number[];
}

/** `GET /health/access.json` (#7600): the missing things agents went on without. No badge counts them. */
export interface AccessData {
  rows: readonly AccessRow[];
  empty: string;
}

/** Access's read: a gap reported, granted or seen granted changes it. */
export const ACCESS_READ: Read = { key: ["health", "access"], url: `${ACCESS_PATH}.json`, facts: ["gaps"] };

/**
 * Where a decision card is answered, and a gap or a group of gaps is marked granted (#7600: they were the Inbox's,
 * `/inbox/…`, which the server still takes from a page drawn before). Each answers JSON with `CardReply`.
 */
/**
 * How long a press may go unseen by the console before it is called not sent (#7787, web/kit/press.tsx `GIVE_UP_MS`):
 * the server's own give-up on a pending one-time value, src/tool-keys.ts `PENDING_GIVEN_UP_MS`, which a spec holds equal.
 */
export const PRESS_GIVE_UP_MS = 120_000;
export const cardAnswerPath = (card: number): string => `/cards/${card}/answer`;
export const GRANTED_PATH = "/gaps/granted";
/** Restart on a stuck claim (#7181), from its row of Work's Needs you (#7646). */
export const stallRestartPath = (issue: number): string => `/stalls/${issue}/restart`;
/** Give back on a stuck claim, from its row of Work's Needs you (#7646) or the issue's own page. */
export const stallReleasePath = (issue: number): string => `/stalls/${issue}/release`;
/** A card's own place on Work, where its row draws it: what every link to a card leads to (#7385). */
export const workCardHref = (card: number): string => `${WORK_PATH}#card-${card}`;

/** One side of a plan's change: its label, and the state it names, if any, as a symbol and that symbol's word. */
interface ChangeSide {
  label: string;
  mark: { symbol: StatusSymbol; word: string } | null;
}

/** One card waiting on the reader, with every word it shows. */
export interface DecisionCard {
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
  /** Said on an `ask` card whose agent carries on with the recommended answer until a person picks (#6887); null otherwise. */
  carryOn: string | null;
  pull: { number: number; href: string; added: number | null; removed: number | null } | null;
  /** What a plan found of its brief's claims (#7617), drawn first; a refuted one is marked. Empty on any other card. */
  claims: readonly { n: number; claim: string; verdict: "CONFIRMED" | "REFUTED" | "UNCHECKED"; evidence: string }[];
  /** Said when its issue's brief has a claims table and its plan sent none (#7617); null otherwise. */
  claimsMissing: string | null;
  changes: readonly { what: string; now: ChangeSide; after: ChangeSide }[];
  youWillSee: readonly string[];
  /** The size, as tiles: a number or a short word over what it counts. */
  size: readonly { value: string; word: string }[];
  /** Recommended first. `value` is what the answer sends; `leads` says where a press on it lands. */
  options: readonly { value: number; label: string; effect: string; recommended: boolean; builds: boolean; leads: string }[];
  /** The plan's words as the console's own safe HTML (src/http/markdown.ts); null for a card with no plan. */
  planHtml: string | null;
  /** Who answers it, said when the reader may not (cards.ts `mayAnswer`); null when they may. Work lists only cards its reader may answer. */
  answeredBy: string | null;
  /**
   * For a card with an option that builds (#7010): the depth its plan recommends, which a person may switch before the
   * press, and why deep cannot be picked (no account has a deep task), or null when it can. Null on any other card.
   */
  depth?: { recommended: TaskDepth; deepOff: string | null } | null;
}

/** What an answer or a Granted press tells the page it was made on: where to go, what came of it, or why nothing was done. */
export type CardReply = { href: string; notice?: string } | { notice: string } | { problem: string };

/** The Members page's address. Its read is the same address with `.json`. */
export const MEMBERS_PATH = "/members";

/** One chapter on Members: its name, the one thing to know, and what is under it. */
export interface MembersChapter {
  key: string;
  name: string;
  /** "Council" on a council; null on a chapter. */
  chip: string | null;
  /** "24 members · started November 24". */
  sub: string;
  big: string | null;
  lines: readonly string[];
  /** Its people this week where it is one row, "12 of 22"; null when it has too few to count, or wasn't counted. */
  end: string | null;
  /** How many people did something each week, oldest first; null while there are too few. `off` is a week without school, `partial` one too short so far to stand beside the others. */
  weeks: { bars: readonly { week: string; people: number; off: boolean; partial: boolean }[]; from: string; to: string; said: string } | null;
}

/** `GET /members.json`: whether the numbers can be trusted now, then the chapters, the one that needs a person first. Every word comes from the server. */
export interface MembersData {
  line: { symbol: StatusSymbol; word: string; title: string; detail: string };
  /** `key` stays the same when a new count changes the title. `whole` is on a section whose chapters are never one row each, because why it lists them is under their names. */
  sections: readonly { key: string; title: string; whole?: boolean; chapters: readonly MembersChapter[] }[];
  places: { title: string; detail: string } | null;
}

/** The answers are counts made elsewhere, so nothing announced on the console changes them (src/lake.ts). */
export const MEMBERS_READ: Read = { key: ["members"], url: `${MEMBERS_PATH}.json`, facts: [] };

/** The Shipping page's address (#7185); it was Metrics until Members came. Its read is the same address with `.json`. */
export const SHIPPING_PATH = "/shipping";

/** The periods Shipping offers, in days; the first time it opens, the middle one. */
export const METRIC_PERIODS = [7, 14, 30] as const;
export type MetricPeriod = (typeof METRIC_PERIODS)[number];
const METRIC_PERIOD_DEFAULT: MetricPeriod = 14;

/** The period an address asks for, or the default for anything else. */
export const periodOf = (asked: string | null): MetricPeriod => METRIC_PERIODS.find((days) => String(days) === asked) ?? METRIC_PERIOD_DEFAULT;

/** A plan in one of Shipping's lists: its issue, and the one word for where it stands or how long it took. */
export interface MetricsPlan {
  plan: number;
  issue: number;
  title: string | null;
  word: string;
  href: string;
}

/** A tile's change against the period before: its words ("Up 12% from 117"), its direction, and whether that is good news (null: neither). */
export interface MetricsChange {
  word: string;
  dir: "up" | "down" | "same";
  good: boolean | null;
}

/** One of the four tiles: its name, its big figure, the line under it, its change, and where pressing it leads. */
export interface MetricsTile {
  key: "merged" | "lead" | "never" | "room";
  word: string;
  figure: string;
  sub: string;
  /** Null when the period before holds no data to compare with, and on Room now. */
  change: MetricsChange | null;
  href: string | null;
  /** Room now only: each account without room, and until when (ISO 8601, said in the reader's own time), or its state's word. */
  outs?: readonly { name: string; until: string | null; word: string }[];
}

/** `GET /shipping.json` (#7601): shipping, waits, waste and account room for a period and an account. Every word comes from the server, but a reset time. */
export interface MetricsData {
  days: MetricPeriod;
  /** The filter's choices: each period in words ("7 days"), and every account seen, by its name ("Account A (octo)" where two people share it). */
  periods: readonly { days: MetricPeriod; words: string }[];
  account: string | null;
  accounts: readonly string[];
  tiles: readonly MetricsTile[];
  /** Plans posted in the period that never merged, by why (`?never=`), most first. */
  never: readonly { key: string; word: string; plans: readonly MetricsPlan[] }[];
  /** Pull requests merged per day, by the account that ran the plan's last build. */
  chart: {
    /** The finding, in words: "Account A merged 77 in 3 days, then ran out". */
    heading: string;
    series: readonly string[];
    /** Per day: the count, and each account's share of the day's merges in whole percent. */
    points: readonly { label: string; count: Readonly<Record<string, number>>; share: Readonly<Record<string, number>> }[];
    /** An account out of usage, from and to in days along the chart (0 is the first day's start), and what it says. */
    bands: readonly { series: string; from: number; to: number; said: string }[];
    /** Said under the chart: how far back the shading reaches, when the period is longer. */
    note: string | null;
  };
  /** Where a merged plan's time goes: each stage's median and slowest tenth, and its slowest plans (`?stage=`). */
  stages: readonly { key: string; word: string; medianMs: number; slowMs: number; median: string; slow: string; tip: string; plans: readonly MetricsPlan[] }[];
  /** One row per account. */
  rows: readonly {
    key: string;
    name: string;
    builds: number;
    merged: number;
    landed: string;
    neverRan: number;
    symbol: StatusSymbol;
    word: string;
    /** While it is full: when it has room again (ISO 8601), said after `word` in the reader's own time. */
    until: string | null;
    meter: AgentsData["accounts"][number]["meter"];
    /** Its weekly use over the kept readings, oldest first, and what pointing at it says. */
    week: { points: readonly number[]; said: string };
  }[];
  /** The sparkline column's heading: how far back meter readings are kept ("Last 14 days"). */
  history: string;
}

/** Shipping's address for a period, an account, the chart's view and an open list, without the parts that are the default. */
export function metricsHref({
  days = METRIC_PERIOD_DEFAULT,
  account = null,
  chart = null,
  never = null,
  stage = null,
}: {
  days?: number;
  account?: string | null;
  chart?: string | null;
  never?: string | null;
  stage?: string | null;
}): string {
  const query = new URLSearchParams();
  if (days !== METRIC_PERIOD_DEFAULT) query.set("days", String(days));
  if (account) query.set("account", account);
  if (chart) query.set("chart", chart);
  if (never) query.set("never", never);
  if (stage) query.set("stage", stage);
  const search = query.toString();
  return search ? `${SHIPPING_PATH}?${search}` : SHIPPING_PATH;
}

/**
 * Shipping's read for an address: its period and account. The chart's view and an open list are drawn from the same
 * answer, so they are not in it. It changes when a journey is written (src/journeys.ts announces "journeys" once it has
 * caught up with a plan, card or pull request), and when an account's meter or state moves ("agents").
 */
export function metricsRead(search: URLSearchParams): Read {
  const days = periodOf(search.get("days"));
  const account = (search.get("account") ?? "").trim().slice(0, 100);
  const query = new URLSearchParams({ days: String(days) });
  if (account) query.set("account", account);
  return { key: ["shipping", String(days), account], url: `${SHIPPING_PATH}.json?${query}`, facts: ["journeys", "agents"] };
}

/** What came of a press, as part 1 of #7182 says it (src/facts.ts `PressNow`): the chip that takes the button's place. */
export interface PressChip {
  words: string;
  symbol: StatusSymbol;
  /** Its row on the Work page, or its agent's page. */
  href: string | null;
  /** True while its row or start is still open: the button stays hidden. */
  open: boolean;
}

/** A Fix button: its words, and the job a press asks for. */
interface FixPress {
  label: string;
  job: string;
}

/**
 * What a Fix press tells a React page: the chip in the button's place, its row on the Work page, or why nothing was
 * started.
 */
export type FixAnswer = { press: PressChip | null; already: boolean; href: string } | { problem: string };

/** The Roadmap's address (#7181). Its read is `/roadmap.json`. */
export const ROADMAP_PATH = "/roadmap";

/**
 * The Roadmap's tabs, in their order. "Idle" keeps its old address, `?tab=quiet`; To triage lists the issues in triage and
 * the ones done by hand, which left Work's Needs you (#7646); All issues is the list that was Issues' page (#7181).
 */
export const ROADMAP_TABS = ["active", "quiet", "finished", "triage", "issues"] as const;
export type RoadmapTab = (typeof ROADMAP_TABS)[number];
export const roadmapTab = (asked: string | null): RoadmapTab => ROADMAP_TABS.find((tab) => tab === asked) ?? "active";

/** Where everything stuck is (#7646): Work's Needs you, where each stuck thing is a row with its one fix. */
export const STUCK_HREF = `${WORK_PATH}#needs_you`;

/** The Roadmap's address for a tab and "Show all", without the parts that are the default. */
export function roadmapHref({ tab = "active", all = false }: { tab?: RoadmapTab; all?: boolean }): string {
  if (tab === "issues") return issuesHref({});
  const query = new URLSearchParams();
  if (tab !== "active") query.set("tab", tab);
  if (all && tab !== "finished" && tab !== "triage") query.set("all", "1");
  const search = query.toString();
  return search ? `${ROADMAP_PATH}?${search}` : ROADMAP_PATH;
}

/** The All issues tab's filters, as its address names them. One list, so the address, the read and the server agree. */
const ISSUE_FILTER_KEYS = ["priority", "area", "epic", "asked", "on", "show"] as const;
export type IssueFilterKey = (typeof ISSUE_FILTER_KEYS)[number];
/** The filters an address carries, as text: what each means (a priority, a section) is the server's to judge (src/work.ts `parseFilter`). */
export type IssueQuery = Partial<Record<IssueFilterKey, string>>;

/** The filters in an address. An epic is a number or nothing; every other value is cut short, never guessed at. */
export function issueQuery(search: URLSearchParams): IssueQuery {
  const query: IssueQuery = {};
  for (const key of ISSUE_FILTER_KEYS) {
    const value = (search.get(key) ?? "").trim().slice(0, 60);
    if (value && (key !== "epic" || /^\d{1,9}$/.test(value))) query[key] = value;
  }
  return query;
}

/** All issues' address with these filters, one part of them changed or dropped. */
export function issuesHref(query: IssueQuery, change: Partial<Record<IssueFilterKey, string | null>> = {}): string {
  const search = new URLSearchParams({ tab: "issues" });
  for (const key of ISSUE_FILTER_KEYS) {
    const value = key in change ? change[key] : query[key];
    if (value) search.set(key, value);
  }
  return `${ROADMAP_PATH}?${search}`;
}

/** All issues' read for an address: its filters. The list shows what Issues' page listened to (src/changes.ts). */
export function issuesRead(search: URLSearchParams): Read {
  const query = issueQuery(search);
  const text = new URLSearchParams(ISSUE_FILTER_KEYS.flatMap((key) => (query[key] ? [[key, query[key]] as [string, string]] : []))).toString();
  return {
    key: ["roadmap", "issues", text],
    url: `${ROADMAP_PATH}/issues.json${text ? `?${text}` : ""}`,
    // What a row shows: the copy's issues and pull requests, who is on one (an agent's claim), and what is stuck.
    facts: ["issues", "pulls", "agents", "stalls"],
  };
}

/** To triage's read (#7646): the issues in triage and the ones done by hand. A row changes with the copy's issues and a plan started on one. */
export const TRIAGE_READ: Read = { key: ["roadmap", "triage"], url: `${ROADMAP_PATH}/triage.json`, facts: ["issues", "plans"] };

/** The Roadmap's read for an address: All issues' list on that tab, To triage's on its own, else the epics. */
const roadmapRead = (search: URLSearchParams): Read => {
  const tab = roadmapTab(search.get("tab"));
  if (tab === "issues") return issuesRead(search);
  return tab === "triage" ? TRIAGE_READ : epicsRead(search);
};

/**
 * The epics' read for an address: every epic or the first of each tab. The tab is drawn from the same answer, so it is
 * not in it. What it shows changes with the copy's issues and pull requests, a stall, an agent and a plan.
 */
export function epicsRead(search: URLSearchParams): Read {
  const all = search.get("all") === "1";
  return { key: ["roadmap", all ? "all" : ""], url: `${ROADMAP_PATH}.json${all ? "?all=1" : ""}`, facts: ["issues", "pulls", "agents", "plans", "stalls"] };
}

/** What an epic's Next row offers: the one thing to do next on it, with every word it says. */
export type RoadmapNext =
  /** A plan to start: `why` says where in the epic's order it was found (#7181). */
  | { kind: "start"; issue: number; title: string; why: string; href: string }
  /** Pull requests ready to merge: the words, and the Work page's address. */
  | { kind: "ready"; words: string; pull: number | null; href: string; button: string }
  /** A plan waits for a yes: its row on the Work page, where Review opens its card. */
  | { kind: "review"; issue: number; href: string; cardHref: string }
  /** A pull request needs a fix before it can merge. */
  | { kind: "fix"; why: string; href: string }
  /** Every free step waits for another issue: the first, and what blocks it. */
  | {
      kind: "blocked";
      issue: number;
      title: string;
      href: string;
      /** "Blocked by #6451 and 8 more": the words before the first blocker, that blocker, and the rest. `all` names every one. */
      chip: { lead: string; first: { number: number; href: string }; rest: string; all: string };
    }
  | { kind: "none"; words: string };

/** One epic, as a card on Active or a row on Idle. */
export interface RoadmapEpic {
  number: number;
  title: string;
  href: string;
  /** Its progress, by where its issues stand: the bar's segments in their order, and the words a screen reader hears. */
  bar: { segments: readonly { key: string; count: number }[]; total: number; words: string };
  done: string;
  /** Issues finished each day, oldest first, with the day's name for the chart's tooltip. */
  finished: readonly { label: string; value: number }[];
  week: string;
  /** The chip's own words ("2 agents"), and everything a hover says. */
  agents: { count: number; label: string; names: readonly string[]; words: string } | null;
  pulls: string | null;
  /** How much under it is stuck, the words of its chip, and where the stuck rows are (Work's Needs you); null when nothing is. */
  stuck: { count: number; words: string; href: string } | null;
  /** On Idle: "Idle 9 days". */
  idle: string;
  next: RoadmapNext;
  /**
   * Its go (#7017): "Go by pdcarlson, Dec 10", so its steps' plans that raise no new decision build with no card; and
   * whether this reader may Revoke it (its giver or the owner). Null when it has none.
   */
  go: { words: string; revoke: boolean } | null;
}

/** `GET /roadmap.json`: the tabs, the tiles and the epics. Every word a tile, a row or a button says comes from the server. */
export interface RoadmapData {
  /** False until the console has read GitHub once: the page says so in place of the epics. */
  copied: boolean;
  notCopied: string;
  owner: boolean;
  /** Each tab's word and, for the epics' tabs, how many it holds. All issues has no number. */
  tabs: readonly { tab: RoadmapTab; word: string; count: number | null }[];
  legend: readonly { key: string; word: string }[];
  tiles: {
    /** Active epics, and how many things moved under them each of the last seven days. */
    moving: { value: number; word: string; trend: readonly { label: string; value: number }[] };
    agents: { value: number; word: string; names: readonly string[] };
    ready: { value: number; word: string; href: string; button: string };
    /** Everything stuck, and where it is: Work's Needs you, each with its fix (#7646). */
    stuck: { value: number; word: string; button: string; href: string };
  };
  active: readonly RoadmapEpic[];
  activeTotal: number;
  quiet: readonly RoadmapEpic[];
  quietTotal: number;
  finished: readonly { number: number; title: string; href: string; closed: string | null }[];
  finishedTotal: number;
  /** The words of each tab's heading and of its empty state. */
  words: { quietNote: string; noActive: string; noQuiet: string; noFinished: string; finishedNewest: string | null; finishedWord: string; idleWord: string };
}

/** One issue in All issues, with every word its row shows. */
export interface IssueRowData {
  number: number;
  title: string;
  href: string;
  symbol: StatusSymbol;
  word: string;
  /** Incident, Stuck, Urgent or High, By hand, Epic: in that order, only those that hold. */
  chips: readonly { words: string; bad: boolean }[];
  /** The epic it is under, or the word for none. */
  epic: { words: string; none: boolean };
  /** Who is on it: a person assigned, else the agent account that claimed it, else the words for no one. */
  on: { words: string; none: boolean };
  pull: { words: string; none: boolean };
  askedBy: string;
  changed: string;
}

/** One section of All issues: its rows, or its heading alone when it is held back to its count (Parked). */
export interface IssueSectionData {
  key: string;
  word: string;
  /** Its count, as the page says it ("1,234"). */
  total: string;
  rows: readonly IssueRowData[];
  /** Said in place of rows when it has none. */
  empty: string;
  /** "Show all 40" (with its address), or "The first 200" (none) when the rows are cut short. */
  more: { words: string; href: string | null } | null;
  /** Its heading alone: held back to its count, with nothing drawn under it. */
  headOnly: boolean;
}

/** `GET /roadmap/issues.json`: All issues for a filter (#7181), as Issues' page drew it. Every word comes from the server. */
export interface IssuesData {
  copied: boolean;
  notCopied: string;
  /** "Copied from GitHub 2 minutes ago". */
  copiedAt: string;
  /** New issue: its address, or why it is greyed. */
  file: { href: string; can: boolean; why: string };
  /** The words of the top row's buttons and of the filters' links. */
  words: { newIssue: string; search: string; filter: string; filterGroup: string; clear: string; allSections: string; remove: string; more: string };
  /** Where the tracker is on GitHub: filing there when the console cannot, and the whole list. */
  github: readonly { label: string; href: string }[];
  /** By hand and Triage, each with its number ("1,234"); pressing the one in force goes back to every section. */
  views: readonly { key: string; word: string; count: string; on: boolean; href: string }[];
  /** The filter menu's groups, each choice an address that adds it or, when it is in force, takes it off. */
  menu: readonly { title: string; choices: readonly { label: string; on: boolean; href: string }[] }[];
  /** The filters in force, each a chip whose address takes it off. */
  chips: readonly { label: string; href: string }[];
  /** Clear filters (keeping a section shown alone), and All sections; null when there is nothing to undo. */
  clear: string | null;
  allSections: string | null;
  /** The columns' words, left to right after the state and number. */
  columns: { issue: string; epic: string; on: string; pull: string; asked: string; changed: string };
  /** With By hand shown: its rows, in place of the sections. */
  byHand: IssueSectionData | null;
  sections: readonly IssueSectionData[];
}

/** What a press on the Roadmap tells it: where to go, what came of it, or why nothing was done. */
export type RoadmapAnswer = { href: string; notice?: string } | { notice: string } | { problem: string } | { again: true; href: string };

/** One issue on To triage (#7646): in triage, or done by hand, with every word its row says. */
export interface TriageRow {
  number: number;
  title: string;
  href: string;
  /** "By hand" for one done by hand, else its triage state's mark. */
  mark: { symbol: StatusSymbol; word: string };
  /** "#7646 · Asked by Paul · Changed 3h ago". */
  detail: string;
  /** Its priority as the picker says it ("Urgent", "No priority"), the one it has, and whether "No priority" is offered (only while in triage). */
  priority: { words: string; value: string | null; clearable: boolean };
  /** Start plan: only on an issue in triage that a plan can start on. One done by hand, or a blocked one, is refused a start (starts.ts `notStartable`). */
  start: boolean;
  /** "Blocked by #12, #13": said in place of Start plan on one an open issue blocks; null otherwise. */
  blockedBy: string | null;
}

/** `GET /roadmap/triage.json`: To triage's rows, newest change first by priority, and the picker's choices. Every word is the server's. */
export interface TriageData {
  copied: boolean;
  /** Said in place of rows before the console has read GitHub once. */
  notCopied: string;
  rows: readonly TriageRow[];
  /** Said in place of rows when there are none. */
  empty: string;
  /** The priorities an issue can be given, in order, each with its word; "none" is offered only on a row whose priority is `clearable`. */
  priorities: readonly { value: string; words: string }[];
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
  return { key: ["find", text, kind], url: `/find.json?${new URLSearchParams({ q: text, kind })}`, facts: ["issues", "pulls"] };
}

/** The Playbook's address (#7404). One lesson is `/playbook/<id>`; its reads are under `/playbook/lessons/`, so no read's address is a page's. */
export const PLAYBOOK_PATH = "/playbook";
export const NEW_LESSON_PATH = `${PLAYBOOK_PATH}/new`;
export const lessonHref = (id: number): string => `${PLAYBOOK_PATH}/${id}`;

/** The Playbook's tabs: which lessons a list shows (src/playbook.ts keeps what each means). */
export const PLAYBOOK_SHELVES = ["in_use", "ready", "in_repo", "retired"] as const;
export type PlaybookShelf = (typeof PLAYBOOK_SHELVES)[number];

/** The list an address asks for: a tab, and the words, area and tool it is narrowed by. Anything not recognised is dropped. */
export interface PlaybookView {
  shelf: PlaybookShelf;
  text?: string;
  area?: string;
  tool?: string;
}

export function playbookView(search: URLSearchParams): PlaybookView {
  const text = (key: string, most: number) => (search.get(key) ?? "").trim().slice(0, most);
  const shelf = PLAYBOOK_SHELVES.find((one) => one === text("shelf", 20)) ?? "in_use";
  return { shelf, ...(text("q", 120) ? { text: text("q", 120) } : {}), ...(text("area", 40) ? { area: text("area", 40) } : {}), ...(text("tool", 60) ? { tool: text("tool", 60) } : {}) };
}

type PlaybookKey = "shelf" | "q" | "area" | "tool";

/** The list's address, with `change` put on it (null takes a part off), and the parts that are the default left out. */
export function playbookHref(view: PlaybookView, change: Partial<Record<PlaybookKey, string | null>> = {}): string {
  const now: Record<PlaybookKey, string | undefined> = { shelf: view.shelf === "in_use" ? undefined : view.shelf, q: view.text, area: view.area, tool: view.tool };
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...now, ...change })) if (value && !(key === "shelf" && value === "in_use")) query.set(key, value);
  const search = query.toString();
  return search ? `${PLAYBOOK_PATH}?${search}` : PLAYBOOK_PATH;
}

/** The Playbook's read. Only a lesson's own change moves it: a person's write or an agent's lesson, verdict or check-in (src/changes.ts). */
export function playbookRead(search: URLSearchParams): Read {
  const view = playbookView(search);
  const href = playbookHref(view);
  const query = href.includes("?") ? href.slice(href.indexOf("?")) : "";
  return { key: ["playbook", view.shelf, view.text ?? "", view.area ?? "", view.tool ?? ""], url: `${PLAYBOOK_PATH}.json${query}`, facts: ["playbook"] };
}

/** The number in a lesson's address (`/playbook/12`, `/playbook/12/edit`), or null. */
function lessonIn(path: string): number | null {
  const found = /^\/playbook\/([1-9]\d{0,11})(?:\/edit)?$/.exec(path);
  return found ? Number(found[1]) : null;
}

/** One lesson's read, for its page and its Rewrite form. An address that names none reads lesson 0, which the server answers 404. */
export function lessonRead(path: string): Read {
  const id = lessonIn(path) ?? 0;
  // Its From line is an issue or a pull request as the copy has it, whose title can change under it.
  return { key: ["playbook", "lesson", String(id)], url: `${PLAYBOOK_PATH}/lessons/${id}.json`, facts: ["playbook", "issues", "pulls"], item: true };
}

/** How a lesson stands, as a row and its page show it. Every word is the server's. */
export interface LessonStanding {
  symbol: StatusSymbol;
  word: string;
}

/** `GET /playbook.json`: the lessons a tab and its filters show. */
export interface PlaybookData {
  /** The tabs, with a count only on Ready for the repo: the lessons waiting on a person. */
  tabs: readonly { shelf: PlaybookShelf; label: string; count: number }[];
  /** The tab shown, its count, and "The first 200" when it holds more than the list shows. */
  title: string;
  count: number;
  tail: string | null;
  rows: readonly {
    id: number;
    standing: LessonStanding;
    doNext: string;
    /** "Held for 3 · Account A · 1h ago". */
    detail: string;
    area: string | null;
    tool: string | null;
  }[];
  /** What an empty list says, for this tab or for a filter that matches nothing. */
  empty: string;
  /** The areas and tools the lessons in use name, most used first: the filter's choices, and what New lesson suggests. */
  areas: readonly string[];
  tools: readonly string[];
  /** What New lesson's form may hold. */
  limits: LessonLimits;
}

/** What a lesson's form may hold: the same limits the tools hold an agent to (src/playbook.ts). */
export interface LessonLimits {
  text: number;
  area: number;
  tool: number;
  where: number;
}

/** A lesson's fields as its form holds them. */
export interface LessonFields {
  doNext: string;
  whatHappened: string;
  area: string;
  tool: string;
  issue: string;
}

/** What can be done to a lesson from its ⋮ menu or its State box, by how it stands. */
export type LessonAct = "rewrite" | "retire" | "bring-back" | "not-moved" | "mark-moved";

/** `GET /playbook/lessons/<id>.json`: one lesson and what agents said of it. */
export interface LessonData {
  id: number;
  standing: LessonStanding;
  /** Who wrote it, and the line under its name: "Account A wrote this for octo-owner, 1h ago". */
  writer: { name: string; agent: boolean; said: string };
  doNext: string;
  whatHappened: string;
  /** How many agents said whether it held: the newest of their words are in `verdicts`. */
  found: number;
  verdicts: readonly { held: boolean; standing: LessonStanding; why: string; detail: string; at: string }[];
  /** The State box: its standing's words, and the line under them ("Held for 2", where it is in the repo, who retired it). */
  state: { word: string; detail: string };
  /** The issue it came from, as the copy knows it. */
  from: { number: number; title: string | null; href: string } | null;
  /** The Details box, in order. A chip with `filter` opens the list narrowed to it. */
  details: readonly { label: string; value: string; filter?: { key: "area" | "tool"; mono: boolean } }[];
  /** What a person may do to it from its ⋮ menu now. */
  acts: readonly LessonAct[];
  /** What it waits on a person for, drawn in its State box: Retire for a lesson agents dispute, where it now is for one ready for the repo. */
  waitsOn: "retire" | "moved" | null;
  fields: LessonFields;
  limits: LessonLimits;
}

/** What a lesson's write answers: where to go, what came of it, or why nothing was done. */
export type LessonAnswer = { href: string; notice: string } | { notice: string } | { problem: string } | { again: true; href: string };

/** The MCP gateway's address (#7403): its address, who is connected, the tools, and the log of every call. */
export const GATEWAY_PATH = "/settings/gateway";
/** One call's own page. Its read is `/settings/gateway/calls/<id>.json`. */
export const callPageHref = (id: number): string => `${GATEWAY_PATH}/calls/${id}`;
/** Where the log is on the gateway: Back from a call opened from outside lands here. */
export const CALLS_HREF = `${GATEWAY_PATH}#calls`;

/** What the log can be narrowed by, as the address names it; `before` is the page of older calls. The server checks each (src/http/gateway-data.ts). */
const CALL_FILTER_KEYS = ["person", "connection", "session", "issue", "tool", "outcome", "all", "before"] as const;
export type CallFilterKey = (typeof CALL_FILTER_KEYS)[number];
export type CallQuery = Partial<Record<CallFilterKey, string>>;

/** The log's filter as the address has it, in one order, so two addresses that mean the same share one read. */
export function callQuery(search: URLSearchParams): CallQuery {
  const query: CallQuery = {};
  for (const key of CALL_FILTER_KEYS) {
    const value = (search.get(key) ?? "").trim();
    if (value) query[key] = value.slice(0, 80);
  }
  return query;
}

/** The gateway with the filter, one part of it changed or dropped. A new filter starts at the newest calls. */
export function gatewayHref(query: CallQuery, change: Partial<Record<CallFilterKey, string | null>> = {}, hash = true): string {
  const merged: Partial<Record<CallFilterKey, string | null>> = { ...query, ...("before" in change ? {} : { before: null }), ...change };
  const search = new URLSearchParams();
  for (const key of CALL_FILTER_KEYS) {
    const value = merged[key];
    if (value) search.set(key, value);
  }
  const text = search.toString();
  return `${GATEWAY_PATH}${text ? `?${text}` : ""}${hash ? "#calls" : ""}`;
}

/** The gateway's read. A call recorded announces "calls" (src/http/call-http.ts), at most once a second. */
export function gatewayRead(search: URLSearchParams): Read {
  // The page's own cursor is kept: a new filter starts at the newest calls, but this read is the page it is on.
  const query = callQuery(search);
  const text = gatewayHref(query, { before: query.before ?? null }, false).slice(GATEWAY_PATH.length);
  return { key: ["gateway", text], url: `${GATEWAY_PATH}.json${text}`, facts: ["calls"] };
}

/** The call a page's path names, or null. */
export function callIn(path: string): number | null {
  const found = /^\/settings\/gateway\/calls\/(\d{1,15})$/.exec(path);
  return found ? Number(found[1]) : null;
}

/** One call's read: a call is written once, but its session's next calls join it as neighbours. */
export function callRead(path: string): Read {
  const id = callIn(path) ?? 0;
  return { key: ["gateway", "call", String(id)], url: `${callPageHref(id)}.json`, facts: ["calls"], item: true };
}

/** One call as a line: in the log, and as a neighbour on a call's page. */
export interface CallLine {
  id: number;
  href: string;
  /** "2:14:07 PM" today, "December 3, 2:14:07 PM" before. */
  when: string;
  /** The tool it called, or the method of a request that called none (drawn quieter). */
  what: string;
  tool: boolean;
  symbol: StatusSymbol;
  /** "Done", "Refused: no such tool". */
  word: string;
  ok: boolean;
  ms: string;
}

/** One row of the log. */
export interface CallRow extends CallLine {
  /** The connection that made it, and who it acts for; null when it was not signed in. */
  who: { label: string; title: string } | null;
  /** The issue it was about, or the one it was working on (`working`), or none. */
  about: { number: number; working: boolean } | null;
}

/** A filter chip: its words, and the address with it added or taken off. */
interface CallChoice {
  label: string;
  href: string;
  on: boolean;
}

/** `GET /settings/gateway.json`: the gateway. Every word is the server's. */
export interface GatewayData {
  /** The address a Claude account is given. */
  address: string;
  tiles: readonly { label: string; value: string }[];
  tools: readonly { name: string; title: string; kind: string; today: string; href: string }[];
  connections: readonly {
    id: number;
    label: string;
    /** Who it acts for, its client, and when it was last used. */
    detail: string;
    callsHref: string;
    /** End this connection: offered only to the person it acts for. */
    mayEnd: boolean;
  }[];
  calls: {
    /** "Calls", or "Requests" while handshakes are shown too. */
    title: string;
    total: string;
    /** "The newest 50 of 1,203" when there are more than are shown. */
    tail: string | null;
    rows: readonly CallRow[];
    empty: string;
    /** The next page back, or null at the oldest. */
    olderHref: string | null;
    /** Back to the newest calls, shown on an older page; null on the newest. */
    newestHref: string | null;
  };
  /** The filter panel's groups. */
  filters: readonly { title: string; choices: readonly CallChoice[]; mono: boolean }[];
  /** The filters in force, each a chip that takes itself off. */
  chips: readonly { label: string; href: string }[];
  /** The log with no filter; null while none is in force. */
  clearHref: string | null;
  /** The issue filter's number as typed, for its box. */
  issue: string;
  note: string;
}

/** `GET /settings/gateway/calls/<id>.json`: everything recorded about one call. Payloads have no token, code or cookie (src/call-log.ts `withoutSecrets`). */
export interface CallData extends CallLine {
  /** The tool's name, or the method's. */
  title: string;
  /** Its number in the log, as words: "1,204". */
  number: string;
  /** "December 3, 2026, 2:14:07 PM Eastern". */
  at: string;
  connection: { label: string; login: string; callsHref: string | null } | null;
  session: { client: string; protocol: string | null; began: string | null; callsHref: string } | null;
  request: { method: string; tool: { name: string; href: string } | null; rpcId: string | null };
  about: { number: number; href: string } | null;
  workingOn: { number: number; href: string } | null;
  status: string | null;
  error: string | null;
  /** Where its time went: "the tool 12 ms". */
  parts: readonly string[];
  sizes: readonly string[];
  source: string | null;
  userAgent: string | null;
  payloads: readonly { title: string; size: string | null; cut: string | null; text: string }[];
  /** Said in place of the payloads once a tool call's are past their keep. */
  gone: string | null;
  /** The calls around it in its session, oldest first. */
  before: readonly CallLine[];
  after: readonly CallLine[];
}

/** What ending a connection tells the page. */
export type GatewayAnswer = { notice: string } | { problem: string };

/** Settings' address (#7405). Its read is `/settings.json`. */
export const SETTINGS_PATH = "/settings";
/** Where the owner saves the stuck rule's two times, and how many agents run at once. */
export const STALL_SETTINGS_PATH = "/settings/stalls";
export const QUEUE_SETTINGS_PATH = "/settings/queue";
/** Settings › Pacing (#7467): keep room for running agents to finish, and the meter's stop lines. */
export const PACING_SETTINGS_PATH = "/settings/pacing";
/** Settings › Read tools (#7762): the owner switches a family of the agents' read tools off for one person. */
export const READS_SETTINGS_PATH = "/settings/reads";
/** Settings › Jobs (#7584): where the owner turns a scheduled job on and sets its days and time, and presses Run now. */
export const JOB_SETTINGS_PATH = "/settings/jobs";
export const JOB_RUN_PATH = "/settings/jobs/run";

/** One number the owner sets on Settings: its name as the form sends it, its words, and its bounds. */
interface SettingsField {
  name: string;
  label: string;
  value: number;
  least: number;
  most: number;
  note: string;
  /** A switch rather than a number: each value the form may send, with its word ("On", "Off"). */
  choices?: readonly { value: number; label: string }[];
}

/** `GET /settings.json`: the session, who can sign in, the agents' two pages, the stuck rule and the start queue. Every word is the server's. */
export interface SettingsData {
  session: { login: string; ends: string };
  /** Who can sign in: their GitHub logins. */
  people: readonly string[];
  /** The MCP gateway and Starting agents, each with how many accounts it has. */
  agents: readonly { key: "gateway" | "accounts"; title: string; detail: string; href: string }[];
  /** The stuck rule's two times, how many agents run at once, and pacing (#7467). Only the owner saves them. */
  forms: readonly { id: "stalls" | "queue" | "pacing" | "reads"; title: string; path: string; fields: readonly SettingsField[]; readOnly: string }[];
  /** The scheduled jobs (#7584): each one's switch, days and time, which only the owner saves, and how its runs went. */
  jobs: readonly SettingsJob[];
  owner: boolean;
}

/** One scheduled job on Settings › Jobs. Every word is the server's. */
export interface SettingsJob {
  slug: string;
  name: string;
  does: string;
  enabled: boolean;
  /** 0 (Sunday) to 6: the days it runs. All seven when it runs every day. */
  weekdays: readonly number[];
  /** "21:07", in the owner's time zone. */
  at: string;
  /** "Sundays at 21:07 New York time · next Dec 13, 21:07", or "Off". */
  when: string;
  /** What came of its newest run, and where to read it; null before its first. */
  lastRun: { words: string; href: string | null; outside: boolean } | null;
  /** Why its newest due time was skipped, or that a run waits in line; null otherwise. */
  note: string | null;
}

/** Settings' read. A connection made or ended, an account set up, and a save are each a person's write, which names every list. */
export const SETTINGS_READ: Read = { key: ["settings"], url: `${SETTINGS_PATH}.json`, facts: ["agents"] };

/** What a save tells the page. */
export type SettingsAnswer = { notice: string } | { problem: string };

/** Starting agents (#7405): which Claude accounts an agent can be started in, what was started, and the task's prompt. Its read is `/settings/accounts.json`. */
export const ACCOUNTS_PATH = "/settings/accounts";
/** The dialogs over it that replace and remove one account's stored start address. */
const ACCOUNTS_REPLACE_PATH = `${ACCOUNTS_PATH}/replace`;
export const ACCOUNTS_REMOVE_PATH = `${ACCOUNTS_PATH}/remove`;
/** Where its forms post: a start address stored, a test agent started, an account marked at its limit and that mark cleared. */
export const ACCOUNTS_ADDRESS_PATH = `${ACCOUNTS_PATH}/address`;
export const ACCOUNTS_TEST_PATH = `${ACCOUNTS_PATH}/test`;
export const LIMIT_PATH = `${ACCOUNTS_PATH}/limit`;
export const LIMIT_CLEAR_PATH = `${LIMIT_PATH}/clear`;

/** The setup's steps, in order (Paul, 12-04, #6857: one step a screen). The step is in the address, so Back steps back. */
export const SETUP_STEPS = ["Task", "Trigger", "Start address", "Test"] as const;
export type SetupStep = 1 | 2 | 3 | 4;
export const setupStepOf = (asked: string | null): SetupStep | null => (asked === "1" || asked === "2" || asked === "3" || asked === "4" ? (Number(asked) as SetupStep) : null);
const labelled = (path: string, key: string, label: string, more: Record<string, string> = {}) => `${path}?${new URLSearchParams({ [key]: label, ...more }).toString()}`;
/**
 * Which of an account's two saved tasks a dialog is about (#7010): standard, or deep (a second task on a stronger model).
 * The same words as the server's (src/starts.ts `DEPTHS`); only a deep one is said in an address.
 */
export type TaskDepth = "standard" | "deep";
const deepPart = (depth: TaskDepth): Record<string, string> => (depth === "deep" ? { depth } : {});
export const depthOf = (asked: string | null): TaskDepth => (asked === "deep" ? "deep" : "standard");
/** One account's setup, over Starting agents. With no step it opens where the account is: at the test once it has an address. With deep, it adds the account's deep task. */
export const setupHref = (label: string, step?: SetupStep, depth: TaskDepth = "standard"): string =>
  labelled(ACCOUNTS_PATH, "setup", label, { ...(step ? { step: String(step) } : {}), ...deepPart(depth) });
export const replaceHref = (label: string): string => labelled(ACCOUNTS_REPLACE_PATH, "label", label);
export const removeHref = (label: string, depth: TaskDepth = "standard"): string => labelled(ACCOUNTS_REMOVE_PATH, "label", label, deepPart(depth));
/** The id of an account's row on Starting agents, so a warning elsewhere (an issue's start warnings) links to it. */
export const accountAnchor = (account: { githubId: number; label: string }) => `account-${account.githubId}-${account.label.replace(/[^A-Za-z0-9]+/g, "-")}`;

/** One start, as a row: what it was for, where, who asked, and how far it got. */
export interface StartLine {
  id: number;
  symbol: StatusSymbol;
  word: string;
  /** Its issue's title, or its kind ("Test") when it was for none. */
  title: string;
  issue: { number: number; href: string } | null;
  /** "Start 12 · Plan · Frapp Devs Admin · by octo-owner · 2 minutes ago". */
  detail: string;
  /** Its session on Claude, which opens only for the account's own person: offered only to them. */
  sessionHref: string | null;
}

/** What a reader may press on an account's row: only on their own account. */
export type AccountPress = "set_up" | "replace" | "test" | "remove" | "mark_limit" | "clear_limit" | "add_deep" | "replace_deep" | "test_deep" | "remove_deep";

/** One Claude account on Starting agents. Every word is the server's (src/http/accounts-data.ts). */
export interface AccountRow {
  /** Its row's id, so a warning elsewhere links to it. */
  anchor: string;
  label: string;
  person: string;
  /** Its one state, by the rule Health › Agents draws with (src/facts.ts `accountState`). */
  symbol: StatusSymbol;
  word: string;
  /** The lines under its name: its starts this hour, what it needs, its prompt, what it can reach, its usage. A gap links to its row on Work, or on Health › Access when the agent went on without it, only for the person it waits on. */
  lines: readonly { text: string; warn: boolean; href: string | null }[];
  /** The seven days' tool calls, oldest first, for its small bars; null where usage was not read. */
  days: readonly { day: string; calls: number; said: string }[] | null;
  daysWords: string;
  own: boolean;
  ready: boolean;
  /** Its saved prompt is older than the console's: the row offers the prompt to copy. */
  stale: boolean;
  /** "The one stored 3 days ago is overwritten.", said on Replace; null with none stored. */
  overwrites: string | null;
  presses: readonly AccountPress[];
  /** This reader's newest test start in it, for the setup's last step: on their own accounts only. */
  lastTest: StartLine | null;
  /** Its deep task (#7010): whether one is stored, whether its prompt is out of date, and this reader's newest test of it. */
  deep: { ready: boolean; stale: boolean; lastTest: StartLine | null };
}

/** `GET /settings/accounts.json`. */
export interface AccountsData {
  accounts: readonly AccountRow[];
  started: readonly StartLine[];
  /** False while the console holds no key to seal a token with: Save is off, and `noKey` says why. */
  canStore: boolean;
  noKey: string;
  /** The scheduled task's prompt, and its version. */
  prompt: { text: string; version: string };
  /** Where the setup's first two steps happen, on Claude. */
  tasks: { href: string; label: string; repository: string };
  /** What the deep task's setup says to pick in the task's model selector (#7010). */
  deepModel: { value: string; more: string };
  /** How long a person can mark their account at its limit for, and the one picked first. */
  limitHours: readonly { value: number; words: string }[];
  limitDefault: number;
}

/** Starting agents' read. A start, a plan, an address stored and a gap each name one of these. */
export const ACCOUNTS_READ: Read = { key: ["accounts"], url: `${ACCOUNTS_PATH}.json`, facts: ["agents", "plans", "gaps"] };

/** What a write on Starting agents tells the page: where to go next with its line, the line alone, or why it was not done. */
export type AccountsAnswer = { href: string; notice: string; bad?: boolean } | { notice: string; bad?: boolean } | { problem: string };

/** Connecting Sentry, PostHog and Vercel from Health (#7072, #7401): the dialog over Overview, its Test again, and Disconnect. */
export const CONNECT_PATH = `${HEALTH_PATH}/connect`;
export const CONNECT_TEST_PATH = `${CONNECT_PATH}/test`;
export const DISCONNECT_PATH = `${HEALTH_PATH}/disconnect`;
export type ProviderName = "sentry" | "posthog" | "vercel";
export const CONNECT_STEPS = ["Make a key", "Paste it", "Test"] as const;
export type ConnectStep = 1 | 2 | 3;
export const connectStepOf = (asked: string | null): ConnectStep | null => (asked === "1" || asked === "2" || asked === "3" ? (Number(asked) as ConnectStep) : null);
export const connectHref = (provider: ProviderName, step?: ConnectStep): string => `${CONNECT_PATH}?${new URLSearchParams({ provider, ...(step ? { step: String(step) } : {}) }).toString()}`;
export const disconnectHref = (provider: ProviderName): string => `${DISCONNECT_PATH}?${new URLSearchParams({ provider }).toString()}`;

/** `GET /health/connect.json?provider=`: what making a provider's key takes, and what is kept now. A kept key is never sent back, only its last four. */
export interface ConnectData {
  provider: ProviderName;
  name: string;
  make: { where: string; href: string; press: string; name: string | null; scopesLabel: string; scopes: readonly string[]; then: string };
  /** What is kept now: the key's last four, whether it can be read (null while the console can't open it yet), its PostHog region, and when it was tested. */
  stored: { hint: string; readable: boolean | null; host: string | null; tested: string } | null;
  canStore: boolean;
  noKey: string;
  /** The fields step 2 asks for. */
  fields: {
    key: { label: string; placeholder: string };
    extra: { label: string; placeholder: string; note: string } | null;
    hosts: readonly { value: string; words: string }[] | null;
  };
  /** Said once a test passed: what reads with it next. */
  next: string | null;
  /** What Disconnect stops, with the kept key's last four; null with no key kept. */
  disconnect: string | null;
}

/** What the connect read answers: the dialog's data, or, to anyone but the owner, why it is not theirs. */
export type ConnectRead = ConnectData | { problem: string };

/** A connect read, by its provider. Health's keys announce "health". */
export function connectRead(search: URLSearchParams): Read {
  // The provider is passed as asked: one the console does not connect is the server's 404, which the dialog says, never
  // another provider's dialog whose presses would act on that provider's key.
  const asked = search.get("provider") ?? "";
  return { key: ["health", "connect", asked], url: `${CONNECT_PATH}.json?${new URLSearchParams({ provider: asked }).toString()}`, facts: ["health"] };
}

/** What a connect write tells the dialog: where to go next with its line, what a test found, or why it was not done. */
export type ConnectAnswer = { href: string; notice: string } | { notice: string; found?: string } | { problem: string };

export interface MovedRoute {
  id: "find" | "work" | "members" | "shipping" | "health" | "health-access" | "health-uptime" | "health-agents" | "health-speed" | "health-errors" | "health-deploys" | "roadmap" | "agents" | "agent" | "playbook" | "lesson-new" | "lesson" | "lesson-edit" | "gateway" | "call" | "settings" | "accounts" | "accounts-replace" | "accounts-remove" | "health-connect" | "health-disconnect";
  /** `/find`, or with a named part: `/things/:number`. */
  path: string;
  /** What the page reads, from its address's query and, for a page with a named part, its path. */
  read(search: URLSearchParams, path: string): Read;
  /**
   * The most its read may cost the server on a cold open (#7665): database queries, waves (round trips in a row, what
   * the person waits on) and calls to GitHub (a page should make none). src/opens-budget.spec.ts opens every route and
   * holds it to this, so a page that grows past it fails there: look at what it reads before raising it.
   */
  budget: ReadBudget;
}

export interface ReadBudget {
  queries: number;
  waves: number;
  github: number;
}

/** The Agents page's address (#7402): what each agent is doing. Health › Agents (`AGENTS_PATH`) is the accounts'. */
export const AGENTS_AT_WORK_PATH = "/agents";
/** Its views, as `?view=` names them. "What needs to happen" is the default and is left out of the address. */
export type AgentsView = "groups" | "epic";
export const agentsView = (asked: string | null): AgentsView => (asked === "epic" ? "epic" : "groups");
export const agentsHref = (view: AgentsView): string => (view === "epic" ? `${AGENTS_AT_WORK_PATH}?view=epic` : AGENTS_AT_WORK_PATH);
/** One agent's page. */
export const agentHref = (id: string): string => `${AGENTS_AT_WORK_PATH}/${id}`;

/** One row of the Agents page: its work, its state, and where it opens (the plan's row on Work while one waits, else its page). */
export interface AgentsRow {
  id: string;
  href: string;
  title: string;
  /** False when it names no issue: the title then says so, quietly. */
  named: boolean;
  number: number | null;
  /** Its account, what is true of it, its stages, for whom, and its last call, in one line. */
  detail: string;
  symbol: StatusSymbol;
  words: string;
}

/** One group of rows. `empty` is said in place of rows when there are none; a folded group (Finished today) opens in place. */
export interface AgentsGroup {
  key: string;
  title: string;
  rows: readonly AgentsRow[];
  empty: string | null;
  folded: boolean;
  /** "Open the epic", on a group under an epic. */
  link: { label: string; href: string } | null;
}

/** `GET /agents.json`: the agents at work in one view, grouped. Every word comes from the server. */
export interface AgentsAtWorkData {
  view: AgentsView;
  groups: readonly AgentsGroup[];
}

/** The Agents page's read: a session's calls, its plans and its work's issue and pull request each change a row. */
export function agentsRead(search: URLSearchParams): Read {
  const view = agentsView(search.get("view"));
  return { key: ["agents", view], url: view === "epic" ? "/agents.json?view=epic" : "/agents.json", facts: ["agents", "plans", "issues", "pulls"] };
}

/** One entry in an agent's thread: a note it left, or a message to or from it. */
export interface AgentTalk {
  key: string;
  at: string;
  /** Who wrote it, and whether that was an agent's connection (drawn as an account) or a person. */
  by: string;
  /** "Finding", "To this agent". */
  chip: string;
  /** The issue a note is on, when that is not the agent's own. */
  issue: { number: number; href: string } | null;
  /** Whether a message for it was handed over yet. */
  heard: { symbol: StatusSymbol; word: string } | null;
  when: string;
  /** The console's own safe HTML (src/http/markdown.ts). */
  html: string;
}

/** `GET /agents/<id>.json`: one agent, what it said and did. Every word comes from the server. */
export interface AgentData {
  id: string;
  title: string;
  number: number | null;
  account: string;
  /** Its session's own link, which opens only for its account; null when it gave none. */
  sessionLink: string | null;
  callsHref: string;
  /** Its plan's card while that waits for a yes, drawn as Work draws it. */
  card: DecisionCard | null;
  /** Notes and messages, oldest first. */
  thread: readonly AgentTalk[];
  textMost: number;
  calls: { total: number; link: string; rows: readonly { id: number; symbol: StatusSymbol; word: string; tool: string; about: { number: number; href: string } | null; when: string }[] };
  state: { symbol: StatusSymbol; words: string; lastCall: string };
  work: readonly { number: number; title: string; href: string; symbol: StatusSymbol; word: string }[];
  /** Said in place of its work when the copy holds none. */
  workEmpty: string | null;
  earlier: readonly { id: string; href: string; symbol: StatusSymbol; words: string; when: string }[];
  details: readonly { label: string; value: string; mono: boolean }[];
}

/** One agent's read, by the id in its address. Its notes and messages, its calls, its plan's card and its work each change it. */
export function agentRead(_search: URLSearchParams, path = ""): Read {
  const id = path.slice(AGENTS_AT_WORK_PATH.length + 1);
  return { key: ["agent", id], url: `${agentHref(id)}.json`, facts: ["agents", "talk", "plans", "cards", "issues", "pulls"], item: true };
}

/** What a message sent from an agent's page tells it: what came of it, why it was not sent, or that the same press was already sent. */
export type MessageAnswer = { notice: string } | { problem: string } | { again: true; href: string };

/** The sidebar's read, on every React page. It listens to what the old sidebar did (src/http/pages.ts `SIDEBAR_AREAS`), and to plans for Work's count; a pull request's change reaches it on its minute's refresh, as Pull requests' count did. */
export const SHELL_READ: Read = { key: ["shell"], url: "/shell.json", facts: ["agents", "cards", "gaps", "stalls", "talk", "issues", "plans"] };
/** The sidebar's read's budget (`MovedRoute.budget`): it comes with every first open. */
export const SHELL_BUDGET: ReadBudget = { queries: 23, waves: 2, github: 0 };

export const ROUTES: readonly MovedRoute[] = [
  {
    id: "find",
    path: "/find",
    read: findRead,
    budget: { queries: 2, waves: 2, github: 0 },
  },
  // One more for the epics with a go (#7634, goes.ts `goStarts`), read beside the rest. One more for everything stuck, which
  // Work now always reads beside the rest (#7646, stalls.ts `stuckNow` and `outOfUsageNow`). One more for the builds stopped at
  // their limit that Move to another account offers (#7732, queue.ts `stoppedAtLimit`), read beside the rest.
  { id: "work", path: WORK_PATH, read: () => WORK_READ, budget: { queries: 33, waves: 3, github: 0 } },
  // Nothing of the console's database: its answers are BigQuery's (src/lake.ts).
  { id: "members", path: MEMBERS_PATH, read: () => MEMBERS_READ, budget: { queries: 1, waves: 1, github: 0 } },
  {
    id: "shipping",
    path: SHIPPING_PATH,
    read: metricsRead,
    budget: { queries: 10, waves: 2, github: 0 },
  },
  // One more for the console's own database egress (#7776, db-egress.ts `egressDays`), read beside the rest.
  { id: "health", path: HEALTH_PATH, read: () => HEALTH_READ, budget: { queries: 11, waves: 2, github: 2 } },
  { id: "health-access", path: ACCESS_PATH, read: () => ACCESS_READ, budget: { queries: 2, waves: 2, github: 0 } },
  { id: "health-uptime", path: UPTIME_PATH, read: () => UPTIME_READ, budget: { queries: 2, waves: 2, github: 0 } },
  { id: "health-agents", path: AGENTS_PATH, read: () => AGENTS_READ, budget: { queries: 10, waves: 2, github: 0 } },
  { id: "health-speed", path: SPEED_PATH, read: speedRead, budget: { queries: 4, waves: 3, github: 0 } },
  { id: "health-errors", path: ERRORS_PATH, read: errorsRead, budget: { queries: 3, waves: 2, github: 1 } },
  { id: "health-deploys", path: DEPLOYS_PATH, read: () => DEPLOYS_READ, budget: { queries: 1, waves: 1, github: 1 } },
  {
    id: "roadmap",
    path: ROADMAP_PATH,
    read: roadmapRead,
    // Three more for the open issues To triage counts (#7646, work.ts `openIssues`), read beside the map.
    budget: { queries: 16, waves: 2, github: 0 },
  },
  { id: "agents", path: AGENTS_AT_WORK_PATH, read: agentsRead, budget: { queries: 7, waves: 3, github: 0 } },
  { id: "agent", path: `${AGENTS_AT_WORK_PATH}/:id`, read: agentRead, budget: { queries: 13, waves: 5, github: 0 } },
  { id: "playbook", path: PLAYBOOK_PATH, read: playbookRead, budget: { queries: 4, waves: 2, github: 0 } },
  // New lesson reads the list: its suggestions are the list's areas and tools, and the list it came from is already held.
  // Before `/playbook/:id`, which "new" would match too.
  { id: "lesson-new", path: NEW_LESSON_PATH, read: () => playbookRead(new URLSearchParams()), budget: { queries: 4, waves: 2, github: 0 } },
  { id: "lesson", path: `${PLAYBOOK_PATH}/:id`, read: (_search, path) => lessonRead(path), budget: { queries: 3, waves: 3, github: 0 } },
  { id: "lesson-edit", path: `${PLAYBOOK_PATH}/:id/edit`, read: (_search, path) => lessonRead(path), budget: { queries: 3, waves: 3, github: 0 } },
  { id: "settings", path: SETTINGS_PATH, read: () => SETTINGS_READ, budget: { queries: 10, waves: 4, github: 0 } },
  // Starting agents, and its dialogs over it: each reads the page's one read.
  { id: "accounts", path: ACCOUNTS_PATH, read: () => ACCOUNTS_READ, budget: { queries: 10, waves: 3, github: 0 } },
  { id: "accounts-replace", path: ACCOUNTS_REPLACE_PATH, read: () => ACCOUNTS_READ, budget: { queries: 10, waves: 3, github: 0 } },
  { id: "accounts-remove", path: ACCOUNTS_REMOVE_PATH, read: () => ACCOUNTS_READ, budget: { queries: 10, waves: 3, github: 0 } },
  // Health's key dialogs over Overview: the dialog's own read; Overview reads its own as it always does.
  { id: "health-connect", path: CONNECT_PATH, read: connectRead, budget: { queries: 2, waves: 2, github: 0 } },
  { id: "health-disconnect", path: DISCONNECT_PATH, read: connectRead, budget: { queries: 2, waves: 2, github: 0 } },
  { id: "gateway", path: GATEWAY_PATH, read: gatewayRead, budget: { queries: 7, waves: 2, github: 0 } },
  { id: "call", path: `${GATEWAY_PATH}/calls/:id`, read: (_search, path) => callRead(path), budget: { queries: 5, waves: 3, github: 0 } },
];

const matches = (pattern: string, path: string) => {
  const want = pattern.split("/");
  const got = path.split("/");
  // A named part never ends in `.json`: `/agents/<id>.json` is the page's read, not the page.
  return want.length === got.length && want.every((part, index) => (part.startsWith(":") ? Boolean(got[index]) && !got[index]?.endsWith(".json") : part === got[index]));
};

/** The moved page at a path, or null when the path is still the server's. */
export const movedRoute = (path: string): MovedRoute | null => ROUTES.find((route) => matches(route.path, path)) ?? null;

/** Every list a React page can listen to: what the browser asks the live stream for. Each item's change is sent without asking (src/http/live-http.ts). */
export const LIVE_FACTS: readonly string[] = [...new Set([...SHELL_READ.facts, ...ROUTES.flatMap((route) => route.read(new URLSearchParams(), route.path).facts)])];
