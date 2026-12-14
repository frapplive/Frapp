import { createHash } from "node:crypto";
import { allSwitchedOff, setSwitches } from "../tool-switches.js";
import type { IncomingMessage, ServerResponse } from "node:http";

import { audit } from "../audit.js";
import { githubAccount } from "../auth/github.js";
import { challengeFor, isVerifier, newVerifier } from "../auth/pkce.js";
import { authorizeUrl, endSupabaseSession, exchangeCode, type SupabaseAuth } from "../auth/supabase.js";
import { isAllowed, type ConsoleConfig } from "../config.js";
import type { Db } from "../db.js";
import { lastBackupAt } from "../backup.js";
import { accountNames, connections } from "../agent-door.js";
import { createActs, isPriority, NotAllowed, NotValid, refusalWords, type Acts, type Asker } from "../github-act.js";
import { GithubRefused, signedByGithub, type GithubApp, type Granted } from "../github-app.js";
import { mayWrite, refreshWriters } from "../stitch-record.js";
import { copyState, type GithubCopy } from "../github-copy.js";
import { createGithub, type Github, type Loaded, type RepoHealth } from "../github.js";
import { announce, AREAS, onAnnounce, parseFacts, type Area } from "../changes.js";
import { createFactCache, KEPT_MS, keptByFacts, type KeptBy } from "../fact-cache.js";
import { createSavedState, type SavedState } from "../item-now.js";
import { createLive, type Live } from "../live.js";
import type { Secrets } from "../secrets.js";
import { countSessions, createSession, endSession, endSessionsOf, findSession, sameToken, SESSION_HOURS, type Session } from "../sessions.js";
import { createFire, createStarts, METER_FRESH_MINUTES, NotStarted, type Fire } from "../starts.js";
import { createCards } from "../cards.js";
import type { StagingReader } from "../staging-read.js";
import type { TeamReads } from "../team-reads.js";
import { createQueue, runQueueOn } from "../queue.js";

/** How often scheduled jobs are checked for a due run, and ended runs recorded (jobs.ts, #7584). */
const JOBS_TICK_MS = 60_000;
/** How often answered `ask` cards nobody took are swept for a resume (cards.ts `sweep`). */
const RESUME_SWEEP_MS = 300_000;
import { sendDueTests, WAKE_TICK_MS } from "../wake-tests.js";
import { MARK_512_PNG, MARK_ICO, MARK_MASKABLE_PNG, MARK_PNG, MARK_TOUCH_PNG } from "../mark-raster.js";
import { personFor, WAITING_KINDS, type Person, type WaitingKind } from "../home.js";
import { createDoor } from "./agent-http.js";
import { itemTalk } from "./agent-view-http.js";
import { createPlaybook } from "./playbook-http.js";
import { cookie, parseCookies } from "./cookies.js";
import { copiedAmong, find, hrefOf, issueChoices, item as readItem, nameFor, pullBoard, related, type FindKind, type Item } from "../work.js";
import { createRoadmapRoutes } from "./roadmap-http.js";
import { fixPullOf, fixTarget, fixViews, type PullKey } from "../fixes.js";
import { pressesOn } from "../presses.js";
import { investigateViews } from "../investigations.js";
import { accessData } from "./access-data.js";
import { openGaps } from "../gaps.js";
import { messagePage, notAvailablePage, signInPage, TAB_ICON, writtenDate, type Sidebar, type Viewer } from "./pages.js";
import { settingsData } from "./settings-data.js";
import { parseClock, parseWeekdays, readJobs, recordRuns, recordSchedules, runJobNow, setJob, tickJobs } from "../jobs.js";
import { atATime, pacingSettings, parseAtATime, parseHours, parseKeepRoom, setAtATime, setMeterStops, setStallHours, stallSettings } from "../settings.js";
import { setAccountMarks } from "./marks.js";
import { readSidebar } from "./sidebar.js";
import { appShell, type WebAssets } from "./app-shell.js";
import { ACCESS_READ, AGENTS_PATH, AGENTS_READ, DEPLOYS_READ, errorsRead, findKind, findRead, HEALTH_PATH, HEALTH_READ, issueQuery, issuesHref, METRICS_PATH, movedRoute, OPENS_PATH, JOB_RUN_PATH, JOB_SETTINGS_PATH, PACING_SETTINGS_PATH, READS_SETTINGS_PATH, periodOf, QUEUE_SETTINGS_PATH, ROADMAP_PATH, SETTINGS_PATH, STUCK_HREF, SETTINGS_READ, SHELL_READ, STALL_SETTINGS_PATH, SPEED_PATH, speedEnv, speedRange, speedRead, speedSource, UPTIME_READ, WORK_PATH, workRowHref, type ErrorFiled, type FindData, type HealthData, type MetricsData, type Read, type RoadmapAnswer, type SettingsAnswer, type SettingsData, type ShellData } from "../../web/routes.js";
import { backupLine, copyLines, egressLine, grantedLine, healthLine, managerLine, shortSha, speedDataLine } from "./health-lines.js";
import { egressDays, type EgressMeter } from "../db-egress.js";
import { deploysData, overviewOf, uptimeData } from "./health-data.js";
import { appSpeed, consoleSpeed } from "./speed-data.js";
import { accountFacts, agentsData } from "../health.js";
import { readPacing } from "../pacing.js";
import { metricsOf, readMetrics } from "../metrics.js";

/**
 * What a speed source whose key is not stored offers the owner (#7401): web's "Connect Vercel". The API reads with
 * Sentry's key, whose own line on Health already carries Connect, so its source offers nothing here.
 */
const speedConnect = (owner: boolean) => (source: "api" | "web") => (source === "web" ? connectAction("vercel", owner) : []);

/** How long Metrics reuses a period's numbers. */
const METRICS_FRESH_MS = 30_000;
import { SCRIPT } from "./script.js";
import { STYLES } from "./styles.js";
import {
  EMPTY_FORM,
  itemPage,
  newIssuePage,
  symbolOf,
  wordOf,
  type Comment,
  type Comments,
  type Confirm,
  type IssueForm,
  type Writing,
} from "./work-pages.js";
import { createStartRoutes } from "./start-http.js";
import { createMeterConnectRoutes } from "./meter-connect-http.js";
import { cliFromEnv, type Cli } from "../claude-cli.js";
import { createCardRoutes } from "./card-http.js";
import { stallOf } from "../stalls.js";
import { monthSpend } from "../manager/spend.js";
import { createLiveRoute } from "./live-http.js";
import { fileError, NoSuchError, newErrors, sentryState, SENTRY_SIGNATURE, signedBySentry, type Sentry } from "../sentry.js";
import { ERRORS_ALL, ERRORS_FIRST, ERRORS_PATH, errorsData, FILE_ERROR_PATH, sentryLines } from "./error-pages.js";
import { createConnections, type KeySource, type Provider, type SentrySource } from "../connections.js";
import { connectAction, connectionLines } from "./connect-data.js";
import { createConnectRoutes } from "./connect-http.js";
import type { GithubState } from "../github-link.js";
import { claimOnce, jsonSaid, onceState, OutcomeUnknown, outcomeOf, Replayed, StillWorking, type Claimed, type JsonSaid } from "../once.js";
import { again, done, NOTICES, refusedFor, noticeOf } from "./notice.js";
import { MANIFEST_PATH, MARK_512_PATH, MARK_MASKABLE_PATH, webManifest } from "./web-manifest.js";
import { createOpens, parseOpens, type Opens } from "../opens.js";
import { createTimings, currentMeter, detached, logFields, metered, meteredDb, onGithub, pathPattern, serverTiming, type Meter, type Timings } from "../timing.js";
import { speedReads } from "../speed.js";
import { BadReport, INGEST_API_SPEED, MAX_REPORT_BYTES, parseReport, RUNTIME_ACCOUNTS, storeReport } from "../api-speed.js";
import { googleIdentity, type IdentityCheck } from "../google-identity.js";
import { GRANT_ISSUE, uptimeView } from "../uptime.js";

export interface AppOptions {
  config: ConsoleConfig;
  secrets: Pick<Secrets, "supabasePublishableKey">;
  db: Db;
  /** True when the database connection checks the server's certificate. */
  databaseVerified: boolean;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  log?: (line: string) => void;
  /** What the Health page reads from GitHub; made from `fetchImpl` when not given. */
  github?: Github;
  /** True where this machine keeps nightly backups, so the Health page shows the newest. */
  backups?: boolean;
  /**
   * The console's copy of GitHub once its App's secrets are stored, else
   * null. Asked on each use, because the secrets can arrive while the
   * server runs.
   */
  copy?: () => { webhookSecret: string; copy: GithubCopy; app: GithubApp } | null;
  /** Why the copy could not be started although something is stored for it (a key Node cannot read, Secret Manager refusing); else null. */
  copyBlocked?: () => string | null;
  /** Where connecting to GitHub stands (github-link.ts). Left out, it is worked out from `copy` and `copyBlocked`, and never "connecting". */
  githubState?: () => GithubState;
  /** The interface font's bytes (Figtree, from packages/theme); without them pages fall back to the system's. */
  font?: Buffer | null;
  /** The stream open pages listen to. The process makes one and ends it when it stops; a test may leave it out. */
  live?: Live;
  /** Starts a session in a Claude account (starts.ts); made from `fetchImpl` when not given. */
  fire?: Fire;
  /** The key start tokens are sealed with, or null while the console holds no secret to make it from. */
  startKey?: () => Buffer | null;
  /** True in the running console: the start queue's runner goes every minute and after each change (queue.ts). Tests run it by hand. */
  runQueue?: boolean;
  /** Whether the manager's Anthropic key is stored, and why it could not be read when it is not (#6877). Asked on each use. Never the key. */
  manager?: () => { on: boolean; blocked: string | null };
  /** The console's reader of Sentry (sentry.ts) once its token is stored, else null. Asked on each use, as `copy` is. */
  sentry?: () => Sentry | null;
  /** Why Sentry's secrets could not be read although something may be stored; else null. */
  sentryBlocked?: () => string | null;
  /** Where the Sentry reader's token came from (connections.ts `SentrySource`). Asked on each use. */
  sentrySource?: () => SentrySource;
  /** The token the Sentry reader holds (the one kept on Health, else Infisical's), for the agents' read tools (#7762). Asked on each use. */
  sentryToken?: () => string | null;
  /** Where the speed reader's Vercel token came from (connections.ts `KeySource`, #7401). Asked on each use. */
  vercelSource?: () => KeySource;
  /** The key provider keys are sealed with (connections.ts), or null while the console holds no secret to make it from. */
  connectionKey?: () => Buffer | null;
  /** Told when a provider's key is kept or removed, so the process reads it again now and not in five minutes. */
  connectionsChanged?: (provider: Provider) => void;
  /** Where each request's time is kept for Health (timing.ts); made here when not given. */
  timings?: Timings;
  /** What browsers measured opening each page (opens.ts, #7665); made here when not given. */
  opens?: Opens;
  /** Checks the Google identity token on the API's speed reports (#7512); made from `fetchImpl` for the console's own address when not given. */
  identity?: IdentityCheck;
  /** The official Claude CLI on the machine (claude-cli.ts, #7467 step 0); made from the machine's environment when not given. */
  cli?: Cli;
  /** The longest a read is kept (fact-cache.ts), unless something it shows is announced as changed first. A test that writes the database behind the console's back sets 0, which keeps none. */
  keptMs?: number;
  /** Whether each thing's state is saved when it changes (item-now.ts). On unless false; a test that writes the database behind the console's back leaves it off. */
  savedState?: boolean;
  /** How often the database round trip is sampled for Health, between the samples Health and the machine's probe take; 0 for none. */
  roundTripEveryMs?: number;
  /** The React pages' bundle (app-shell.ts), read from the build at boot. Without it a moved route says the build has no pages. */
  web?: WebAssets | null;
  /** The reader of the staging database for `staging_query` (staging-read.ts, #7764), or null while its connection string is not stored. Asked on each use. */
  staging?: () => StagingReader | null;
  /** Beta Watch's reads of the app's databases (team-reads.ts, #7943); left out where a console has none. */
  team?: TeamReads;
  /** The console's own count of what it reads from its database (db-egress.ts, #7776): Health's "Database egress" line. */
  egress?: EgressMeter;
}

/**
 * Sent with every response: a page loads its styles, its font and its one
 * script from the console's own address and from nowhere else, runs no
 * script written into a page, and sits in no frame.
 */
const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy":
    "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; img-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  // Not `no-referrer`: under that policy a browser sends `Origin: null` with
  // the console's own form posts, which the write check below must refuse.
  // `same-origin` still tells no other site where a visitor came from.
  "Referrer-Policy": "same-origin",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Strict-Transport-Security": "max-age=31536000",
  "Cache-Control": "no-store",
};

/** The addresses `work()` answers: Issues, one issue or pull request, and Find's read (its page is React's: web/pages/find.tsx). */
const ITEM_PATHS = /^\/(?:issues|find\.json)$|^\/issues\/(?:new|related\.json)$|^\/(?:issues|pulls)\/\d{1,9}$/;

/**
 * Where an address from before the sidebar was laid out again (#6861) is
 * now: Work's tabs became places of their own. Links to them sit in GitHub
 * comments, notes and old tool answers, so they keep landing. "Needs you"
 * became the Inbox (#7054), which folded into Work (#7600): `/needs-you`,
 * `/inbox` and its Answered page land there. A fragment stays with the
 * browser, so `/inbox#card-12` lands on `/work#card-12`. A write under
 * `/inbox/` is not a read and is still taken where it was (card-http.ts).
 * The old Stuck page's addresses land on Work's Needs you, where
 * everything stuck lives now (#7646).
 */
export function movedFrom(path: string): string | null {
  if (path === "/needs-you/stalls" || path === "/inbox/stalls" || path === "/stalls") return STUCK_HREF;
  if (path === "/needs-you" || path.startsWith("/needs-you/") || path === "/inbox") return WORK_PATH;
  if (path === "/inbox/answered") return `${WORK_PATH}#done`;
  if (path === "/work/roadmap") return "/roadmap";
  if (path === "/work/pulls") return WORK_PATH;
  if (path === "/work/new") return "/issues/new";
  if (path === "/work/related.json") return "/issues/related.json";
  const one = /^\/work\/(issues|pulls)\/(\d{1,9})$/.exec(path);
  return one ? `/${one[1]}/${one[2]}` : null;
}

/**
 * Where an address of Queue or Pull requests lands on the Work page (#7420): `/queue?row=12` on that row,
 * `/pulls?tab=needs_fix` on the section that holds those rows, and the Roadmap's old Stuck list (`?show=stuck`) on
 * Needs you (#7646). Only these exact paths: `/pulls/123` stays the pull request's own page.
 */
export function workFrom(path: string, search: URLSearchParams): string | null {
  // The Roadmap's Stuck list is gone (#7646): a link to it lands where everything stuck is.
  if (path === ROADMAP_PATH && search.get("show") === "stuck") return STUCK_HREF;
  if (path === "/queue") {
    const row = search.get("row") ?? "";
    return /^\d{1,12}$/.test(row) ? workRowHref(Number(row)) : WORK_PATH;
  }
  if (path !== "/pulls") return null;
  const tab = search.get("tab");
  // Ready to merge and Needs a fix are what waits on a person; the merge queue and the rest move on their own.
  return tab === "merge_queue" || tab === "open" ? `${WORK_PATH}#running` : `${WORK_PATH}#needs_you`;
}

/** What `shell` marks a page that fetches itself again with (pages.ts), taken off a page that answers a form. */
const LIVE_ATTRIBUTE = / data-live-areas="[a-z,]*"/;

const PKCE_SECONDS = 600;
const HEALTH_CACHE_MS = 5_000;
const MAX_FORM_BYTES = 8_192;
/** A form that writes an issue or a comment. The text's own limit is checked after; this bounds what is read to find out. */
const MAX_WRITE_BYTES = 1024 * 1024;
/** After a view waited for GitHub to say what the App may do and got no answer, how long before another view waits. */
const GRANTED_RETRY_MS = 30_000;
/** The longest a page waits to learn what the App may do. */
const GRANTED_WAIT_MS = 1_500;
/** How long Health waits for a read of GitHub that is on its way, before it shows the answer it kept. */
const HEALTH_WAIT_MS = 1_500;
/** GitHub caps a delivery at 25 MB; what the console subscribes to is a few hundred KB at most. A larger one is refused, and the catch-up read finds its change. */
const MAX_HOOK_BYTES = 2 * 1024 * 1024;
/** Deliveries whose bodies are being read at one moment. The signature can only be checked once the body is in memory, so this bounds what a stranger can make the console hold. */
const HOOKS_AT_ONCE = 4;
/** The shape of GitHub's signature header; anything else is refused before a byte of the body is read. */
const HOOK_SIGNATURE = /^sha256=[0-9a-f]{64}$/;
const WEB_MANIFEST = webManifest();
const etagOf = (body: string | Buffer) => `"${createHash("sha256").update(body).digest("base64url").slice(0, 16)}"`;
const ASSETS: Record<string, { body: string | Buffer; type: string; etag: string }> = {
  "/assets/console.css": { body: STYLES, type: "text/css; charset=utf-8", etag: etagOf(STYLES) },
  "/assets/console.js": { body: SCRIPT, type: "text/javascript; charset=utf-8", etag: etagOf(SCRIPT) },
  "/assets/mark.svg": { body: TAB_ICON, type: "image/svg+xml", etag: etagOf(TAB_ICON) },
  // The same mark for what cannot draw an SVG: a list of connectors in Claude, a crawler that keeps sites' icons.
  "/assets/mark.png": { body: MARK_PNG, type: "image/png", etag: etagOf(MARK_PNG) },
  // A phone's home screen: square and with nothing see-through, because the phone rounds it and paints black where it can see through.
  "/assets/mark-touch.png": { body: MARK_TOUCH_PNG, type: "image/png", etag: etagOf(MARK_TOUCH_PNG) },
  // The console installed as an app (#7021): its manifest, read before anyone signs in, and the icons it names.
  [MANIFEST_PATH]: { body: WEB_MANIFEST, type: "application/manifest+json", etag: etagOf(WEB_MANIFEST) },
  [MARK_512_PATH]: { body: MARK_512_PNG, type: "image/png", etag: etagOf(MARK_512_PNG) },
  [MARK_MASKABLE_PATH]: { body: MARK_MASKABLE_PNG, type: "image/png", etag: etagOf(MARK_MASKABLE_PNG) },
  // Asked for by address alone, before any page has been read.
  "/favicon.ico": { body: MARK_ICO, type: "image/x-icon", etag: etagOf(MARK_ICO) },
};
/** How many comments one page shows, and how long an item's comments are kept before GitHub is asked again. */
const COMMENT_ROWS = 100;
const COMMENTS_FRESH_MS = 60_000;
/** The longest an item's page waits for its comments when none are kept, before it says they are loading. */
const COMMENTS_WAIT_MS = 600;
/** The sidebar's counts come from nearly everything (what waits, ready to merge, agents), so any change but the playbook's, Health's or the call log's drops it. */
const SIDEBAR_DROPS: readonly Area[] = AREAS.filter((area) => area !== "playbook" && area !== "health" && area !== "calls");
/**
 * The sidebar is kept until a fact it reads changes (`SIDEBAR_DROPS`), or until the soonest moment one of its agents'
 * symbols lapses with the clock alone (pages.ts `SidebarAgent.until`), so the page that draws itself again then never gets
 * the old one back; and this long at most, for what else the clock moves (a claim turning stuck). It was a flat 5 s, and
 * read every open issue each time (#7776).
 */
const SIDEBAR_KEPT_MS = 30_000;
/** The shortest a sidebar is kept, so an agent whose symbol has just lapsed does not make every request read it again. */
const SIDEBAR_KEPT_LEAST_MS = 1_000;

/** How long an answer kept at `from` may stand: until the soonest agent symbol lapses, at least a second, at most `ceiling` (#7776). */
export function sidebarCeiling(agents: readonly { until?: Date | null }[], from: number, ceiling: number): number {
  const lapses = agents.flatMap((agent) => (agent.until ? [agent.until.getTime() - from] : []));
  return lapses.length ? Math.min(ceiling, Math.max(SIDEBAR_KEPT_LEAST_MS, Math.min(...lapses))) : ceiling;
}
/**
 * What an item's page shows changes with: the copy's issues and pull requests, a stall, a start or a queue row, and any agent's
 * or note's change, since an agent leaving it, a note on an epic's child or a start being picked up name another issue or none.
 */
const ITEM_DROPS: readonly Area[] = ["issues", "pulls", "stalls", "plans", "agents", "talk"];
/** Health's reads are kept at most this long: an uptime check or a speed sample may change them without a word. */
const HEALTH_KEPT_MS = 30_000;
/** How often the database round trip is sampled for Health. */
const ROUND_TRIP_EVERY_MS = 30_000;

/** Where each kind the old Hub landing listed lives now (#6948, moved again by #7076 and #7180): its "Show all" links, kept working. */
const SHOWN_AT: Record<WaitingKind, string> = {
  // Ready pull requests live on Work's Needs you (#7180, #7420), and account warnings on Settings.
  merge: WORK_PATH,
  // What was the Inbox's is Work's Needs you (#7600).
  agents: `${WORK_PATH}#needs_you`,
  gaps: `${WORK_PATH}#needs_you`,
  // Everything stuck is a row of Work's Needs you, with its fix (#7646).
  stuck: STUCK_HREF,
  // Health › Agents is the accounts' one home (#7183).
  accounts: AGENTS_PATH,
  errors: ERRORS_PATH,
  incidents: HEALTH_PATH,
  by_hand: issuesHref({ show: "by_hand" }),
  triage: issuesHref({ show: "triage" }),
};
/** Kinds renamed since a link to them was written: an old "Show all" still lands on its rows. */
const RENAMED: Readonly<Record<string, WaitingKind>> = { prompt: "accounts", stalled: "stuck" };
const shownAt = (show: string | null) => {
  const kind = WAITING_KINDS.find((one) => one === show) ?? (show ? RENAMED[show] : undefined);
  return kind ? SHOWN_AT[kind] : null;
};

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function readBody(request: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, "That request is too large.");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

async function readForm(request: IncomingMessage, limit = MAX_FORM_BYTES): Promise<URLSearchParams> {
  if (!(request.headers["content-type"] ?? "").startsWith("application/x-www-form-urlencoded")) {
    throw new HttpError(415, "That request's format is not supported.");
  }
  return new URLSearchParams((await readBody(request, limit)).toString("utf8"));
}

/**
 * The console's request handler. One rule decides everything outside sign-in
 * and the health route: no session for an allowlisted account, no page. The
 * allowlist is read again on every request, so removing an account in a
 * deploy ends its access at once, not when its session runs out.
 */
export function createApp(options: AppOptions) {
  const { config, databaseVerified } = options;
  // Every call counts against the request it runs for (timing.ts), whichever piece of the server makes it.
  const db = meteredDb(options.db);
  const timings = options.timings ?? createTimings();
  const opens = options.opens ?? createOpens();
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? (() => new Date());
  const log = options.log ?? ((line: string) => console.log(line));
  // The one cache (fact-cache.ts): a read kept until a change it depends on is announced, and never past its ceiling.
  const cache = createFactCache({ now: () => now().getTime(), keptMs: options.keptMs ?? KEPT_MS });
  const secure = config.publicUrl.startsWith("https:");
  // The `__Host-` prefix makes a browser refuse the cookie unless it is
  // Secure, has Path=/ and names no Domain, so no sibling site can set it.
  const SESSION_COOKIE = secure ? "__Host-console_session" : "console_session";
  const PKCE_COOKIE = secure ? "__Host-console_pkce" : "console_pkce";
  const supabase: SupabaseAuth = {
    supabaseUrl: config.supabaseUrl,
    publishableKey: options.secrets.supabasePublishableKey,
    fetchImpl,
  };
  const callbackUrl = `${config.publicUrl}/auth/callback`;
  // `live` is made below, and is there by the time a read lands.
  const identity = options.identity ?? googleIdentity(new URL(config.publicUrl).origin, fetchImpl, now);
  const github = options.github ?? createGithub({ fetchImpl, now, loaded: () => announce(live, ["health"]) });
  const startedAt = now();
  const font = options.font ?? null;
  const web = options.web ?? null;
  // Named by their content's hash, so a browser keeps them for good; only the signed-in are sent them, like every page.
  const webFiles = new Map(web ? [[web.script.path, { body: web.script.body, type: "text/javascript; charset=utf-8" }], [web.style.path, { body: web.style.body, type: "text/css; charset=utf-8" }]] : []);

  let healthAt = 0;
  let healthy = false;
  async function databaseReachable(fresh = false): Promise<boolean> {
    const at = now().getTime();
    if (!fresh && at - healthAt < HEALTH_CACHE_MS) return healthy;
    let timer: NodeJS.Timeout | undefined;
    try {
      const sent = performance.now();
      await Promise.race([
        db.query("select 1").then(() => timings.roundTrip(performance.now() - sent)),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("timed out")), 3_000);
        }),
      ]);
      healthy = true;
    } catch {
      healthy = false;
    } finally {
      clearTimeout(timer);
    }
    healthAt = at;
    return healthy;
  }

  // Sampled between looks, so Health's round trip is not only the moments someone opened it. The timer holds no process open.
  const roundTripEveryMs = options.roundTripEveryMs ?? ROUND_TRIP_EVERY_MS;
  if (roundTripEveryMs > 0) setInterval(() => void databaseReachable(true), roundTripEveryMs).unref();

  function send(
    response: ServerResponse,
    status: number,
    body: string | Buffer,
    headers: Record<string, string | string[]> = {},
    type = "text/html; charset=utf-8",
  ) {
    const meter = currentMeter();
    // Read back by `handle` for Health › Speed: headers given to `writeHead` cannot be read with `getHeader`.
    // A React page's wait is its JSON read, so those count as pages too (#7184).
    if (meter) meter.page = type.startsWith("text/html") || type.startsWith("application/json");
    const location = headers.Location;
    if (typeof location === "string") sentLocation.set(response, location);
    // A claimed write's JSON answer: whether it said a problem (once.ts `outcomeOf`, #7787). Every route answers through here.
    if (type.startsWith("application/json") && typeof body === "string" && claims.has(response.req)) sentJson.set(response, jsonSaid(body));
    response.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": type, ...(meter ? { "Server-Timing": serverTiming(meter) } : {}), ...headers });
    // Only a page that was asked for by address fetches itself again when something changes (script.ts): one
    // that answers a form would be asked for again with a GET its address may not answer, or answer differently.
    const fetchable = response.req.method === "GET" || typeof body !== "string" ? body : body.replace(LIVE_ATTRIBUTE, "");
    response.end(response.req.method === "HEAD" ? undefined : fetchable);
  }

  /** Where an answer sent the person, for the form's one-time value (once.ts): headers given to `writeHead` cannot be read back. */
  const sentLocation = new WeakMap<ServerResponse, string>();
  /** What a JSON answer said, for the form's one-time value (once.ts `outcomeOf`): a write answered 2xx with no `problem` was done (#7787). */
  const sentJson = new WeakMap<ServerResponse, JsonSaid>();
  /** An answer in JSON: a React page's read, or its write. */
  const json = (response: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => send(response, status, JSON.stringify(body), headers, "application/json");
  /**
   * A React page's read (web/routes.ts): kept until a fact it shows is announced as changed (`read.facts`), with an ETag
   * that names the one answer kept. A browser that sends it back while that answer still stands is told 304 before
   * anything is read. `private, no-cache`: the browser keeps it and asks again each time, never a shared cache.
   */
  async function keptJson(request: IncomingMessage, response: ServerResponse, read: Read, person: string, body: () => Promise<unknown>, kept?: KeptBy) {
    const key = `json:${person}:${read.url}`;
    // What the read says it shows, unless the server keeps it by a rule of its own (the sidebar's).
    const by = kept ?? keptByFacts(parseFacts(read.facts));
    const headers = { "Cache-Control": "private, no-cache" };
    const held = cache.tagOf(key, by);
    if (held && request.headers["if-none-match"] === held) return send(response, 304, "", { ...headers, ETag: held }, "application/json");
    // The tag of the answer this request read, and only while that answer still stands: a change announced while it was read leaves none.
    const { value, tag } = await cache.keptTagged(key, by, async () => JSON.stringify(await body()));
    return send(response, 200, value, { ...headers, ...(tag ? { ETag: tag } : {}) }, "application/json");
  }
  /** True for a React page's write, which asks for JSON (web/api.ts `postForm`); a server page's form does not. */
  const wantsJson = (request: IncomingMessage) => (request.headers.accept ?? "").includes("application/json");
  /** The one-time value a request's form claimed (once.ts), settled by `handle` once the request's work has ended. */
  const claims = new WeakMap<IncomingMessage, Claimed>();

  const redirect = (response: ServerResponse, location: string, cookies: string[] = []) =>
    send(response, 303, "", { Location: location, ...(cookies.length ? { "Set-Cookie": cookies } : {}) });

  const clear = (name: string) => cookie(name, "", { maxAgeSeconds: 0, secure });

  /** The signed-in, still-allowlisted session for a request, or what to answer instead. */
  async function sessionFor(request: IncomingMessage): Promise<{ id: string; session: Session } | "none" | "refused"> {
    const id = parseCookies(request.headers.cookie).get(SESSION_COOKIE);
    if (!id) return "none";
    // The once-a-minute `last_seen_at` write leaves the request's meter, and the page does not wait on it.
    const session = await findSession(db, id, now(), (write) =>
      void detached(write).catch((error: unknown) => log(JSON.stringify({ event: "session_seen_failed", reason: (error as Error).message }))),
    );
    if (!session) return "none";
    if (!isAllowed(config, session.githubId)) {
      await endSessionsOf(db, session.githubId);
      await audit(db, "session_ended_not_on_allowlist", session);
      return "refused";
    }
    return { id, session };
  }

  async function signIn(response: ServerResponse) {
    const verifier = newVerifier();
    redirect(response, authorizeUrl(config.supabaseUrl, callbackUrl, challengeFor(verifier)), [
      cookie(PKCE_COOKIE, verifier, { maxAgeSeconds: PKCE_SECONDS, secure }),
    ]);
  }

  async function callback(request: IncomingMessage, response: ServerResponse, url: URL) {
    const code = url.searchParams.get("code");
    const verifier = parseCookies(request.headers.cookie).get(PKCE_COOKIE);
    // GitHub or Supabase sends the person back without a code when the
    // sign-in was cancelled or failed; a code with no verifier did not start
    // in this browser.
    if (!code || !verifier || !isVerifier(verifier)) {
      return send(response, 400, signInPage("Sign-in did not complete."), { "Set-Cookie": [clear(PKCE_COOKIE)] });
    }
    let exchanged;
    try {
      exchanged = await exchangeCode(supabase, code, verifier);
    } catch (error) {
      log(JSON.stringify({ event: "sign_in_failed", reason: (error as Error).message }));
      return send(response, 400, signInPage("Sign-in did not complete."), { "Set-Cookie": [clear(PKCE_COOKIE)] });
    }
    let account;
    try {
      account = await githubAccount(exchanged.providerToken, fetchImpl);
    } catch (error) {
      await endSupabaseSession(supabase, exchanged.accessToken);
      log(JSON.stringify({ event: "sign_in_failed", reason: (error as Error).message }));
      return send(response, 502, signInPage("GitHub did not confirm the account."), { "Set-Cookie": [clear(PKCE_COOKIE)] });
    }
    // The console keeps its own session, so Supabase's is ended either way.
    await endSupabaseSession(supabase, exchanged.accessToken);
    if (!isAllowed(config, account.githubId)) {
      await audit(db, "sign_in_refused", account);
      return send(response, 403, notAvailablePage(), { "Set-Cookie": [clear(PKCE_COOKIE)] });
    }
    const { id } = await createSession(db, account, now());
    await audit(db, "sign_in", account);
    // Someone who came to connect a Claude account goes back to that page.
    const next = door.afterSignIn(request);
    redirect(response, next?.location ?? "/", [
      cookie(SESSION_COOKIE, id, { maxAgeSeconds: SESSION_HOURS * 3600, secure }),
      clear(PKCE_COOKIE),
      ...(next?.cookies ?? []),
    ]);
  }

  /**
   * A write is accepted only from the console's own pages: its origin, and the session's token in the form. Then the
   * form's one-time value is claimed (once.ts): the same form received again throws `Replayed` or `StillWorking`, which
   * `handle` answers, and nothing runs twice. `handle` settles the value from how this request was answered, once its
   * work has ended (`outcomeOf`): never when the browser goes away meanwhile, since the work goes on.
   */
  async function requireCsrf(request: IncomingMessage, session: Session, limit = MAX_FORM_BYTES): Promise<URLSearchParams> {
    if (request.headers.origin !== config.publicUrl) throw new HttpError(403, "That request did not come from the console.");
    const form = await readForm(request, limit);
    if (!sameToken(form.get("csrf") ?? "", session.csrfToken)) {
      throw new HttpError(403, "That request did not come from the console.");
    }
    const claimed = await claimOnce(db, session.githubId, form.get("once"), now);
    if (claimed) claims.set(request, claimed);
    return form;
  }

  /**
   * A delivery from GitHub. The only route a caller without a session may
   * post to, and what lets it in is the signature: GitHub's HMAC of the
   * exact bytes under a secret only GitHub and the console hold. Answers
   * before the reading the delivery leads to, well inside GitHub's ten
   * seconds.
   *
   * The signature covers the body, so the body has to be read before the
   * caller is known. What a stranger can make the console hold is bounded
   * first: no signature of the right shape, no read; a stated length over
   * the cap, no read; and only a few bodies are read at one moment.
   */
  let hooksBeingRead = 0;
  /**
   * What GitHub's and Sentry's deliveries share: the method, whether the console can take one, and
   * the bounds above, then the body once its signature checks. Answers a refusal itself and returns
   * null; otherwise the body, a way to read a header, and the plain answer to send.
   */
  async function signedDelivery(
    request: IncomingMessage,
    response: ServerResponse,
    door: { ready: boolean; signature: string; shape: RegExp; verify: (body: Buffer, signature: string | undefined) => boolean; refused: string },
  ) {
    // `Connection: close` on a refusal: its body was never read, so the connection cannot carry another request.
    const plain = (status: number, headers: Record<string, string> = {}) => send(response, status, "", headers, "text/plain");
    const unread = (status: number) => plain(status, { Connection: "close" });
    if (request.method !== "POST") return void send(response, 405, "", { Allow: "POST", Connection: "close" }, "text/plain");
    // Not connected yet: the sender records the delivery as failed, and it can be sent again from its settings.
    if (!door.ready) return void unread(503);
    const header = (name: string) => {
      const value = request.headers[name];
      return typeof value === "string" ? value : undefined;
    };
    if (!door.shape.test(header(door.signature) ?? "")) {
      log(JSON.stringify({ event: door.refused, reason: "no signature" }));
      return void unread(401);
    }
    if (Number(header("content-length") ?? 0) > MAX_HOOK_BYTES) return void unread(413);
    // The sender records this one as failed, and the catch-up read finds its change.
    if (hooksBeingRead >= HOOKS_AT_ONCE) return void unread(503);
    let body: Buffer;
    hooksBeingRead += 1;
    try {
      body = await readBody(request, MAX_HOOK_BYTES);
    } finally {
      hooksBeingRead -= 1;
    }
    if (!door.verify(body, header(door.signature))) {
      log(JSON.stringify({ event: door.refused, reason: "signature" }));
      return void plain(401);
    }
    return { body, header, plain };
  }

  async function hook(request: IncomingMessage, response: ServerResponse) {
    const connected = options.copy?.() ?? null;
    const signed = await signedDelivery(request, response, {
      ready: connected !== null,
      signature: "x-hub-signature-256",
      shape: HOOK_SIGNATURE,
      verify: (body, signature) => connected !== null && signedByGithub(connected.webhookSecret, body, signature),
      refused: "hook_refused",
    });
    if (!signed || !connected) return;
    const { body, header, plain } = signed;
    const id = header("x-github-delivery");
    const event = header("x-github-event");
    // GitHub sends a delivery as JSON, or as a form whose `payload` field is that JSON, by a setting of the webhook. Either is read.
    const text = body.toString("utf8");
    const form = (header("content-type") ?? "").startsWith("application/x-www-form-urlencoded");
    let payload: unknown;
    try {
      payload = JSON.parse(form ? (new URLSearchParams(text).get("payload") ?? "") : text);
    } catch {
      payload = undefined;
    }
    if (!id || !event || payload === undefined) {
      log(JSON.stringify({ event: "hook_refused", reason: "a signed delivery that could not be read" }));
      return plain(400);
    }
    const { taken } = await connected.copy.deliver({ id: id.slice(0, 100), event: event.slice(0, 100), payload });
    return plain(taken ? 202 : 200);
  }

  /**
   * The API's speed report (#7512, api-speed.ts): let in by a Google identity token for the API's own runtime account in
   * the environment the report names, under the same bounds as a hook's body (`signedDelivery`): a stated length over the
   * cap, no read, and only a few read at one moment. The log names the environment and the counts, never the token.
   */
  let reportsBeingRead = 0;
  async function ingestApiSpeed(request: IncomingMessage, response: ServerResponse) {
    const plain = (status: number, headers: Record<string, string> = {}) => send(response, status, "", headers, "text/plain");
    if (request.method !== "POST") return plain(405, { Allow: "POST", Connection: "close" });
    const token = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(request.headers.authorization ?? "")?.[1];
    if (!token) return plain(401, { Connection: "close" });
    if (Number(request.headers["content-length"] ?? 0) > MAX_REPORT_BYTES) return plain(413, { Connection: "close" });
    if (!(request.headers["content-type"] ?? "").startsWith("application/json")) return plain(415, { Connection: "close" });
    const checked = await identity(token);
    if ("refused" in checked) {
      log(JSON.stringify({ event: "api_speed_refused", reason: checked.refused }));
      return plain(401, { Connection: "close" });
    }
    // Only the API's runtime accounts get as far as a read slot and the body; which environment it may write is checked
    // once the report names one.
    if (!Object.values(RUNTIME_ACCOUNTS).includes(checked.identity.email)) {
      log(JSON.stringify({ event: "api_speed_refused", reason: "another account" }));
      return plain(403, { Connection: "close" });
    }
    if (reportsBeingRead >= HOOKS_AT_ONCE) return plain(503, { Connection: "close" });
    let body: Buffer;
    reportsBeingRead += 1;
    try {
      body = await readBody(request, MAX_REPORT_BYTES);
    } finally {
      reportsBeingRead -= 1;
    }
    let report;
    try {
      report = parseReport(JSON.parse(body.toString("utf8")), now());
    } catch (error) {
      const reason = error instanceof BadReport ? error.message : "not JSON";
      log(JSON.stringify({ event: "api_speed_refused", reason }));
      return plain(400);
    }
    // The account must be the one that runs the API in the environment the report names: staging cannot write production's.
    if (checked.identity.email !== RUNTIME_ACCOUNTS[report.env]) {
      log(JSON.stringify({ event: "api_speed_refused", reason: "another account", env: report.env }));
      return plain(403);
    }
    const { added, repeated } = await storeReport(db, report);
    log(JSON.stringify({ event: "api_speed_report", env: report.env, revision: report.revision.slice(0, 100), added, repeated, skipped: report.skipped }));
    return plain(204);
  }

  const githubState = (): GithubState => options.githubState?.() ?? (options.copy?.() ? "connected" : options.copyBlocked?.() ? "blocked" : "not_configured");

  /**
   * A delivery from Sentry's internal integration (sentry.ts), let in by its signature alone under
   * the same bounds as GitHub's (`signedDelivery`). It answers before any reading of Sentry, inside
   * Sentry's one second: the delivery only names an issue for the queue to read. The log names the
   * request and the action, never the body.
   */
  async function sentryHook(request: IncomingMessage, response: ServerResponse) {
    const sentry = options.sentry?.() ?? null;
    const secret = sentry?.clientSecret ?? null;
    const signed = await signedDelivery(request, response, {
      ready: secret !== null,
      signature: "sentry-hook-signature",
      shape: SENTRY_SIGNATURE,
      verify: (body, signature) => secret !== null && signedBySentry(secret, body, signature),
      refused: "sentry_hook_refused",
    });
    if (!signed || !sentry) return;
    const { body, header, plain } = signed;
    let payload: { action?: unknown } | undefined;
    try {
      payload = JSON.parse(body.toString("utf8")) as { action?: unknown };
    } catch {
      payload = undefined;
    }
    const resource = header("sentry-hook-resource");
    if (!resource || payload === undefined) {
      log(JSON.stringify({ event: "sentry_hook_refused", reason: "a signed delivery that could not be read" }));
      return plain(400);
    }
    const { taken } = sentry.deliver(resource.slice(0, 40), payload);
    log(JSON.stringify({ event: "sentry_delivery", request: (header("request-id") ?? "").slice(0, 100), resource: resource.slice(0, 40), action: typeof payload?.action === "string" ? payload.action.slice(0, 40) : null, taken }));
    return plain(taken ? 202 : 200);
  }

  /** "File and plan it" on a new error: the issue that holds it, filed only when none does (sentry.ts `fileError`), and its page, where the start menu is. */
  async function fileErrorAct(request: IncomingMessage, response: ServerResponse, session: Session, sentryId: string) {
    await requireCsrf(request, session);
    // Health › Errors presses it from React (#7184) and is told in JSON where the issue is, or why it was not filed.
    const refuse = (status: number, problem: string) => {
      if (!wantsJson(request)) throw new HttpError(status, problem);
      json(response, status, { problem } satisfies ErrorFiled);
    };
    const connected = options.copy?.() ?? null;
    if (!connected) return refuse(403, "The console is not connected to GitHub, so nothing can be filed from here.");
    const asker: Asker = { githubId: session.githubId, login: session.login, name: await askerName(session) };
    try {
      const { number, filed } = await fileError(db, actsOf(connected.app), asker, sentryId);
      log(JSON.stringify({ event: filed ? "sentry_error_filed" : "sentry_error_linked", number }));
      // One already holding it was linked, not filed again: the line says so.
      const to = done(hrefOf({ isPull: false, number }), "error_filed", { n: number });
      const href = filed ? to : again(to);
      return wantsJson(request) ? json(response, 200, { href } satisfies ErrorFiled) : redirect(response, href);
    } catch (error) {
      if (error instanceof NoSuchError) return refuse(404, error.message);
      if (error instanceof NotValid) return refuse(422, error.message);
      log(JSON.stringify({ event: "write_failed", what: "sentry_error_filed", reason: (error as Error).message }));
      if (wantsJson(request)) return json(response, 502, { problem: refusalWords(error) } satisfies ErrorFiled);
      return send(response, 502, messagePage("Not filed", refusalWords(error)));
    }
  }

  // Metrics is read again whenever an agent works or a plan moves, and most of its numbers are counts over days: one
  // read per period serves every account for a while, and the filter is applied to it. A journey written moves those, so
  // "journeys" announced drops it (fact-cache.ts), and the read the page makes on hearing it is fresh. The accounts as they
  // stand now (Room now, each row's Now) are read on their own and dropped on "agents", as Health › Agents' rows are.
  async function metricsData(url: URL): Promise<MetricsData> {
    const days = periodOf(url.searchParams.get("days"));
    const [facts, accounts] = await Promise.all([
      cache.kept(`metrics:${days}`, { areas: ["journeys"], maxMs: Math.min(METRICS_FRESH_MS, options.keptMs ?? KEPT_MS) }, () => readMetrics(db, days, now())),
      cache.kept("metrics:accounts", { areas: ["agents"], maxMs: Math.min(METRICS_FRESH_MS, options.keptMs ?? KEPT_MS) }, async () => {
        const [list, read] = await Promise.all([starts.accounts(), accountFacts(db, now())]);
        return { accounts: list, meters: read.meters ?? new Map(), ...(read.stops ? { stops: read.stops } : {}) };
      }),
    ]);
    // An account the period never saw is "All": the filter cannot pick it, and an empty page would say nothing.
    return metricsOf(facts, accounts, days, now(), (url.searchParams.get("account") ?? "").trim() || null);
  }

  async function route(request: IncomingMessage, response: ServerResponse) {
    const method = request.method ?? "GET";
    const url = new URL(request.url ?? "/", config.publicUrl);
    const path = url.pathname;
    const reading = method === "GET" || method === "HEAD";

    // Is the process answering at all? The machine's updater asks this before
    // it restarts a hung server; it says nothing about the database.
    if (path === "/livez" && reading) {
      return send(response, 200, JSON.stringify({ ok: true, release: config.release }), {}, "application/json");
    }
    if (path === "/healthz" && reading) {
      const reachable = await databaseReachable();
      return send(
        response,
        reachable ? 200 : 503,
        JSON.stringify({ ok: reachable, release: config.release, database: reachable ? "reachable" : "unreachable", github: githubState() }),
        {},
        "application/json",
      );
    }
    // The agent door: what Claude's servers call, and the documents that tell them how to sign in.
    if (await door.open(request, response, path)) return;
    if (path === "/hooks/github") return hook(request, response);
    if (path === "/hooks/sentry") return sentryHook(request, response);
    if (path === INGEST_API_SPEED) return ingestApiSpeed(request, response);
    const asset = ASSETS[path];
    if (asset && reading) {
      const headers = { ETag: asset.etag, "Cache-Control": "no-cache" };
      if (request.headers["if-none-match"] === asset.etag) return send(response, 304, "", headers);
      return send(response, 200, asset.body, headers, asset.type);
    }
    if (path === "/assets/figtree.woff2" && reading && font) {
      response.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "font/woff2", "Cache-Control": "public, max-age=604800" });
      return response.end(request.method === "HEAD" ? undefined : font);
    }
    if (path === "/auth/login" && reading) return signIn(response);
    if (path === "/auth/callback" && reading) return callback(request, response, url);
    if (!reading && method !== "POST") {
      return send(response, 405, messagePage("Not allowed", "That request is not allowed."), { Allow: "GET, HEAD, POST" });
    }

    const found = await sessionFor(request);
    if (found === "refused") return send(response, 403, notAvailablePage(), { "Set-Cookie": [clear(SESSION_COOKIE)] });
    if (found === "none") {
      if (door.signedOut(request, response, url)) return;
      if (path === "/" && reading) return send(response, 200, signInPage());
      // A script's own question gets an answer it can tell from a page (web/api.ts sends the browser to sign in; the old Find reads `results`).
      if (path.endsWith(".json") && reading) return send(response, 401, JSON.stringify({ results: [] }), {}, "application/json");
      // Nothing about which pages exist is told to someone who is not signed in.
      if (reading) return redirect(response, "/");
      return send(response, 401, signInPage("Sign in to continue."));
    }
    const { id } = found;
    const meter = currentMeter();
    if (meter) meter.signedIn = true;

    if (liveRoute.signedIn(request, response, url, found.session)) return;
    // What the browser measured opening pages (#7665, web/opens.ts): numbers only, from the console's own page. Answered
    // here, before the sidebar is read for a page and before a write announces a change, which this is not: announcing
    // would mark every open tab's reads stale for a report about speed.
    if (method === "POST" && path === OPENS_PATH) {
      const form = await requireCsrf(request, found.session);
      opens.record(parseOpens(form.get("opens")));
      return send(response, 204, "", {}, "text/plain");
    }
    // An address from before the sidebar was laid out again (#6861) lands where its page is now, with its query.
    // Queue and Pull requests became Work (#7420): an old link lands on its row or its section there.
    const onWork = reading ? workFrom(path, url.searchParams) : null;
    if (onWork) return send(response, 301, "", { Location: onWork });
    const moved = reading ? movedFrom(path) : null;
    // A query goes before a fragment the new address names (`/work#done`).
    if (moved) return send(response, 301, "", { Location: moved.includes("#") ? moved.replace("#", `${url.search}#`) : moved + url.search });
    // The React pages (#7174): their bundle, the shell page a moved route answers with, and the sidebar's read.
    // None of them draws the server's sidebar, so none reads it here.
    const webFile = reading ? webFiles.get(path) : undefined;
    if (webFile) return send(response, 200, webFile.body, { "Cache-Control": "private, max-age=31536000, immutable" }, webFile.type);
    // An error's address from before Health had tabs (#7183): `list_errors` handed out `/health?errors=all#error-…`.
    // The browser keeps the fragment across the redirect, so the link still lands on its row.
    if (reading && path === HEALTH_PATH && url.searchParams.get("errors") === "all") return redirect(response, `${ERRORS_PATH}${url.search}`);
    if (reading && movedRoute(path)) {
      if (!web) return send(response, 503, messagePage("Unavailable", "This build of the console has no pages bundle. Build it with: npm run build -w frapp-console"));
      // The page's first reads go out with the page (#7665): its own, and the sidebar's.
      const first = movedRoute(path)?.read(url.searchParams, path).url;
      return send(response, 200, appShell(found.session.csrfToken, web, [...(first ? [first] : []), SHELL_READ.url]));
    }
    if (reading && path === SHELL_READ.url) {
      const person = personFor(config, found.session);
      // Its ETag follows the sidebar's own read, which every change but the playbook's or Health's drops.
      return keptJson(request, response, SHELL_READ, `${person.githubId}:${person.owner}`, () => shellData(found.session), sidebarKeptBy(sidebarKey(person), `json:${person.githubId}:${person.owner}:${SHELL_READ.url}`));
    }
    // How a write ended, for a React page that a server write redirected to (notice.ts; Health › Overview after Disconnect).
    if (reading && path === "/notice.json") return json(response, 200, { notice: await noticeOf(db, url.searchParams) });
    // Where a press's one-time value stands, for a press whose answer is slow or lost (once.ts `onceState`, #7787). The person's own values only.
    if (reading && path === "/once.json") {
      const state = await onceState(db, found.session.githubId, url.searchParams.get("value") ?? "", now);
      return send(response, 200, JSON.stringify({ state }), { "Cache-Control": "no-store" }, "application/json");
    }
    const healthRead = reading ? healthJson(request, response, found.session, url) : null;
    if (healthRead) return healthRead;
    // Every page draws the sidebar, with its counts and the agents at work, a form's answer too.
    // A redirect draws no sidebar either, so it does not read it.
    // The Hub has no pages (#7179): its address and every path under it only redirect (below).
    const hubIsGone = path === "/hub" || path.startsWith("/hub/");
    const drawsNoSidebar = hubIsGone || path === "/" || path === "/auth/logout" || path.endsWith(".json");
    // What draws a page also draws accounts' marks: the connected accounts' names are read for it (marks.ts).
    const drawsNoMarks = hubIsGone || path === "/" || path === "/auth/logout" || path.endsWith(".json");
    const [read] = await Promise.all([drawsNoSidebar ? undefined : sidebar(found.session), drawsNoMarks ? undefined : accountNames(db).then(setAccountMarks)]);
    // How the last write ended, when the address says (notice.ts): drawn by the frame of the page it landed on.
    const notice = reading && url.searchParams.has("done") && !drawsNoSidebar ? await noticeOf(db, url.searchParams) : null;
    const session: Viewer = { ...found.session, ...(read ? { sidebar: read } : {}), ...(notice ? { notice } : {}) };
    // A person's change from any page reaches the other pages that are open, theirs and everyone's, from this one
    // place, once it has been answered. What it changed is not worked out per form: an extra refresh costs little.
    // Nothing is read from the request and nothing is written: an old link, or a page left open on the Hub, lands on Work,
    // which has the Hub's place in the sidebar. The old landing's "Show all" links (`/hub?show=triage`) still go where that kind lives.
    if (hubIsGone) return redirect(response, (reading && path === "/hub" ? shownAt(url.searchParams.get("show")) : null) ?? WORK_PATH);
    if (method === "POST" && path !== "/auth/logout") {
      response.once("finish", () => {
        if (response.statusCode < 400) announce(live, AREAS);
      });
    }
    if (await door.signedIn(request, response, url, session)) return;
    if (await playbook.signedIn(request, response, url, session)) return;
    if (await startRoutes.signedIn(request, response, url, session)) return;
    if (await roadmapRoutes.signedIn(request, response, url, session)) return;
    if (await cardRoutes.signedIn(request, response, url, session)) return;
    if (await connectRoutes.signedIn(request, response, url, session)) return;
    if (await meterConnect.signedIn(request, response, url, session)) return;
    if (path === STALL_SETTINGS_PATH && method === "POST") return saveStallSettings(request, response, session);
    if (path === QUEUE_SETTINGS_PATH && method === "POST") return saveQueueSettings(request, response, session);
    if (path === PACING_SETTINGS_PATH && method === "POST") return savePacingSettings(request, response, session);
    if (path === READS_SETTINGS_PATH && method === "POST") return saveReadSettings(request, response, session);
    if (path === JOB_SETTINGS_PATH && method === "POST") return saveJobSettings(request, response, session);
    if (path === JOB_RUN_PATH && method === "POST") return runJob(request, response, session);
    const filing = method === "POST" ? FILE_ERROR_PATH.exec(path) : null;
    if (filing) return fileErrorAct(request, response, session, filing[1] as string);
    if (method === "POST") {
      if (path !== "/auth/logout") return act(request, response, session, path);
      await requireCsrf(request, session);
      await endSession(db, id);
      await audit(db, "sign_out", session);
      // The JSON reads may be kept by the browser to revalidate (`keptJson`, `private, no-cache`): signing out clears them.
      return send(response, 303, "", { Location: "/", "Set-Cookie": [clear(SESSION_COOKIE)], "Clear-Site-Data": '"cache"' });
    }
    // The console opens on Work, where what waits on a person is (#7600). The old landing's "Show all" links (`/?show=triage`) go where that kind now lives.
    if (path === "/") return redirect(response, shownAt(url.searchParams.get("show")) ?? WORK_PATH);
    if (ITEM_PATHS.test(path)) return work(response, session, url);
    if (path === `${METRICS_PATH}.json`) return send(response, 200, JSON.stringify(await metricsData(url)), {}, "application/json");
    if (path === SETTINGS_READ.url) {
      // The session's own end, and whether the reader is the owner, are in it: kept per session.
      return keptJson(request, response, SETTINGS_READ, `${found.session.githubId}:${found.session.expiresAt.getTime()}`, () => settingsRead(found.session));
    }
    throw new HttpError(404, "There is no such page.");
  }

  /** Each of Health's reads is kept until what it shows is announced as changed, and at most HEALTH_KEPT_MS. */
  const healthKept = <T>(key: string, areas: readonly Area[], read: () => Promise<T>) => cache.kept(`health:${key}`, { areas, maxMs: Math.min(HEALTH_KEPT_MS, options.keptMs ?? KEPT_MS) }, read);

  /** Health's JSON reads (#7183, #7184, web/routes.ts): one for each tab. Null when the path is none of them. */
  function healthJson(request: IncomingMessage, response: ServerResponse, session: Session, url: URL): Promise<void> | null {
    const path = url.pathname;
    const kept = { areas: [] as Area[], maxMs: Math.min(HEALTH_KEPT_MS, options.keptMs ?? KEPT_MS) };
    const by = (read: Read): KeptBy => ({ ...kept, ...keptByFacts(parseFacts(read.facts)) });
    const person = personFor(config, session);
    // The owner's lines carry the keys' presses, so the owner's answer is kept apart from everyone else's.
    if (path === HEALTH_READ.url) return keptJson(request, response, HEALTH_READ, String(person.owner), () => overviewData(session), by(HEALTH_READ));
    // Access (#7600): each reader may grant only some gaps, so the answer is kept per person.
    if (path === ACCESS_READ.url) return keptJson(request, response, ACCESS_READ, `${person.githubId}:${person.owner}`, async () => accessData(await openGaps(db), person, now()), by(ACCESS_READ));
    if (path === UPTIME_READ.url) return keptJson(request, response, UPTIME_READ, "anyone", async () => uptimeData(await uptimeView(db, now()), now(), GRANT_ISSUE), by(UPTIME_READ));
    if (path === AGENTS_READ.url) {
      // Only an account's own person is offered its fix, so the answer is kept per person.
      return keptJson(request, response, AGENTS_READ, String(person.githubId), async () => {
        const [accounts, line, facts, running, pacing] = await Promise.all([starts.accounts(), queue.line(), accountFacts(db, now()), queue.runningStarts(), readPacing(db, now(), METER_FRESH_MINUTES)]);
        // A start paused at its account's limit (#7467): the row says how many wait there for the reset.
        const paused = new Map<string, number>();
        const runningIn = new Map<string, number>();
        for (const one of running) {
          runningIn.set(`${one.accountGithubId}\n${one.account}`, (runningIn.get(`${one.accountGithubId}\n${one.account}`) ?? 0) + 1);
          if (!one.limitUntil || one.limitUntil.getTime() <= now().getTime()) continue;
          const key = `${one.accountGithubId}\n${one.account}`;
          paused.set(key, (paused.get(key) ?? 0) + 1);
        }
        return agentsData(accounts, line, { ...facts, paused, running: runningIn, pacing }, now(), person.githubId, claudeCli.installed());
      }, by(AGENTS_READ));
    }
    if (path === `${SPEED_PATH}.json`) {
      const read = speedRead(url.searchParams);
      const source = speedSource(url.searchParams.get("source"));
      const env = speedEnv(url.searchParams.get("env"));
      // The console's own pages are read from memory; the app's from the collector's tables, with why a source has none.
      // The owner's answer carries "Connect Vercel" when its key is not stored, so it is kept apart from everyone else's.
      return keptJson(request, response, read, String(person.owner), async () =>
        source === "console"
          ? consoleSpeed(timings.read(), opens.read())
          : appSpeed(db, source, env, await healthKept("speed", ["health"], () => speedReads(db)), now(), speedConnect(person.owner), speedRange(url.searchParams.get("range")), connectAction("posthog", person.owner)), by(read));
    }
    if (path === `${ERRORS_PATH}.json`) {
      const read = errorsRead(url.searchParams);
      const all = url.searchParams.get("errors") === "all";
      const sentry = options.sentry?.() ?? null;
      return keptJson(request, response, read, "anyone", async () => {
        const [errors, write, state] = await Promise.all([
          healthKept(`errors:${all}`, ["errors"], () => newErrors(db, now(), all ? ERRORS_ALL : ERRORS_FIRST)),
          writing(),
          sentry ? healthKept("sentry", ["errors", "health"], () => sentryState(db)) : null,
        ]);
        return errorsData(errors, write, now(), all, state !== null);
      }, by(read));
    }
    // It waits on GitHub only briefly (`healthSoon`); a read that lands later announces "health", and the page reads again.
    if (path === DEPLOYS_READ.url) return keptJson(request, response, DEPLOYS_READ, "anyone", async () => deploysData(await healthSoon(), now()), by(DEPLOYS_READ));
    return null;
  }

  /** `GET /health.json`: each domain's state, the open incidents, the console's own lines, the checks on main and the accounts that are not Ready. */
  async function overviewData(session: Session): Promise<HealthData> {
    const owner = personFor(config, session).owner;
    const connected = options.copy?.() ?? null;
    const manager = options.manager?.() ?? { on: false, blocked: null };
    const sentry = options.sentry?.() ?? null;
    // Each time this read is worked out again (keptJson keeps it at most HEALTH_KEPT_MS), it takes a fresh round trip beside the ones sampled between, and counts the sessions.
    // It waits on GitHub only briefly (`healthSoon`): past that it shows the last answer, and the read lands for the next look.
    const [reachable, sessions, repo, lastBackup, copied, granted, spend, state, accounts, uptime, keys, speed, meters, egress] = await Promise.all([
      databaseReachable(true),
      countSessions(db, now()),
      healthSoon(),
      options.backups ? healthKept("backup", ["health"], () => lastBackupAt(db)) : ("off" as const),
      connected ? healthKept("copy", ["health", "issues", "pulls"], () => copyState(db)) : null,
      connected ? grantedSoon(connected.app) : null,
      manager.on ? healthKept("spend", ["agents"], () => monthSpend(db, now())) : null,
      sentry ? healthKept("sentry", ["errors", "health"], () => sentryState(db)) : null,
      healthKept("accounts", ["agents"], () => starts.accounts()),
      healthKept("uptime", ["health"], () => uptimeView(db, now())),
      healthKept("keys", ["health"], () => providerKeys.status()),
      healthKept("speed", ["health"], () => speedReads(db)),
      healthKept("meters", ["agents"], () => accountFacts(db, now())),
      healthKept("egress", ["health"], () => egressDays(db, now())),
    ]);
    const incidentsCopied = await copiedAmong(db, repo.data?.incidents.map((incident) => incident.number) ?? []);
    // Every open incident the copy holds can be investigated from its row (#7059).
    const investigations = await investigateViews(db, [...incidentsCopied].map((number) => ({ number, incident: true, open: true })), now());
    const lines = [
      healthLine("ok", "Running", "Release", shortSha(config.release)),
      reachable ? healthLine("ok", "Reachable", "Database", "Reachable") : healthLine("bad", "Unreachable", "Database", "Unreachable"),
      databaseVerified ? healthLine("ok", "Verified", "Database connection", "Encrypted, server verified") : healthLine("wt", "Not verified", "Database connection", "Encrypted, server not verified"),
      healthLine("ok", "Running", "Running since", writtenDate(startedAt)),
      backupLine(lastBackup, now()),
      egressLine(egress, options.egress?.top() ?? [], now()),
      ...copyLines(copied, now(), connected ? null : (options.copyBlocked?.() ?? null)),
      ...(connected ? [grantedLine(granted)] : []),
      managerLine(spend ? { on: true, blocked: manager.blocked, ...spend } : { on: false, blocked: manager.blocked }),
      ...sentryLines(state, sentry ? null : (options.sentryBlocked?.() ?? null), Boolean(sentry?.clientSecret), now()),
      ...connectionLines(keys, { sentry: options.sentrySource?.() ?? null, vercel: options.vercelSource?.() ?? null }, owner, now()),
      speedDataLine(speed, now(), speedConnect(owner)),
      healthLine("idle", "Count", "Signed-in sessions", String(sessions)),
    ];
    return overviewOf({ uptime, repo, incidentsCopied, investigations, lines, accounts, meters, now: now(), owner });
  }

  /** `GET /settings.json` (#7405): the session, who can sign in, starting agents, the stuck rule, the start queue and pacing. */
  async function settingsRead(session: Session): Promise<SettingsData> {
    const [connected, startable, stalls, atOnce, pacing, readsOff, jobs] = await Promise.all([connections(db), starts.readyCount(), stallSettings(db), atATime(db), pacingSettings(db), allSwitchedOff(db), readJobs(db, now(), queue)]);
    return settingsData({ session, config, connections: connected.length, startable, stalls, atATime: atOnce, pacing, readsOff, jobs, owner: personFor(config, session).owner, now: now() });
  }

  /**
   * One of Settings' two saves, which only the owner makes (settings.ts). The React page asks in JSON and is told in
   * place; a form sent without it lands on Settings with its line, or is told why on a page of its own.
   */
  async function saveSettings(request: IncomingMessage, response: ServerResponse, session: Session, anchor: "stalls" | "queue" | "pacing" | "reads" | "jobs", save: (form: URLSearchParams, by: { githubId: number; login: string; owner: boolean }) => Promise<string | void>) {
    const form = await requireCsrf(request, session);
    const by = { githubId: session.githubId, login: session.login, owner: personFor(config, session).owner };
    const back = `${SETTINGS_PATH}#${anchor}`;
    let said: string | void;
    try {
      said = await save(form, by);
    } catch (error) {
      if (!(error instanceof NotValid || error instanceof NotAllowed || error instanceof NotStarted)) throw error;
      const status = error instanceof NotAllowed ? 403 : 422;
      if (wantsJson(request)) return json(response, status, { problem: error.message } satisfies SettingsAnswer);
      throw new HttpError(status, error.message);
    }
    // Accepted, with where it is: the same form received again is told it was done (once.ts), not run a second time.
    if (wantsJson(request)) return json(response, 202, { notice: said || NOTICES.settings_saved.done } satisfies SettingsAnswer, { Location: back });
    // A press that says what came of it (Run now) lands back on Settings, where the job's row shows it; a save says it was saved.
    return redirect(response, said ? back : done(back, "settings_saved"));
  }

  /** The owner sets the stuck rule's two times (settings.ts). */
  const saveStallSettings = (request: IncomingMessage, response: ServerResponse, session: Session) =>
    saveSettings(request, response, session, "stalls", async (form, by) => {
      const flagHours = parseHours(form.get("flag_hours") ?? "", "The flag time");
      const releaseHours = parseHours(form.get("release_hours") ?? "", "The release time");
      await setStallHours(db, by, { flagHours, releaseHours }, now());
    });

  /** The owner sets how many agents the start queue runs at once (settings.ts, queue.ts). */
  const saveQueueSettings = (request: IncomingMessage, response: ServerResponse, session: Session) =>
    saveSettings(request, response, session, "queue", async (form, by) => {
      await setAtATime(db, by, parseAtATime(form.get("at_a_time") ?? ""), now());
      // More room may let rows in line start now.
      queue.nudge();
    });

  /** The owner sets pacing and the meter's stop lines (settings.ts, pacing.ts). */
  const savePacingSettings = (request: IncomingMessage, response: ServerResponse, session: Session) =>
    saveSettings(request, response, session, "pacing", async (form, by) => {
      await setMeterStops(db, by, { session: Number(form.get("stop_session")), weekly: Number(form.get("stop_weekly")), keepRoom: parseKeepRoom(form.get("keep_room") ?? "") }, now());
      // More room may let rows in line start now.
      queue.nudge();
    });

  /** The owner switches the agents' read tools on or off, per person and family (tool-switches.ts, #7762). */
  const saveReadSettings = (request: IncomingMessage, response: ServerResponse, session: Session) =>
    saveSettings(request, response, session, "reads", async (form, by) => {
      await setSwitches(db, by, config.allowlist, form, now());
    });

  /** The owner turns a scheduled job on or off and sets its days and time (jobs.ts, #7584). */
  const saveJobSettings = (request: IncomingMessage, response: ServerResponse, session: Session) =>
    saveSettings(request, response, session, "jobs", async (form, by) => {
      const enabled = form.get("enabled");
      if (enabled !== "1" && enabled !== "0") throw new NotValid("A job is On or Off.");
      // The jobs tick comments the saved schedule on the heartbeat issue, which judges the job by it (#7591).
      await setJob(db, by, form.get("job") ?? "", { enabled: enabled === "1", weekdays: parseWeekdays(form.getAll("weekdays").flatMap((value) => value.split(",")).filter(Boolean)), atMinute: parseClock(form.get("at") ?? "") }, now());
      announce(live, ["agents"]);
    });

  /** The owner's Run now on a job: one run joins the start queue at once (jobs.ts `runJobNow`). */
  const runJob = (request: IncomingMessage, response: ServerResponse, session: Session) =>
    saveSettings(request, response, session, "jobs", async (form, by) => {
      const placed = await runJobNow(db, queue, by, form.get("job") ?? "");
      if (placed.state === "started") return placed.already ? `A run of it is already going, in ${placed.started.account}.` : `Started in ${placed.started.account}.`;
      return placed.already ? "A run of it already waits in the start queue." : `It waits in the start queue${placed.reason ? `: ${placed.reason}` : "."}`;
    });

  /**
   * An item's comments, which the copy does not hold: read through the App
   * when its page is opened, and kept a minute so a reload does not ask
   * again. Null where the console is not connected to GitHub.
   */
  const commentsKey = (number: number) => `comments:${number}`;
  /** Kept a minute whatever is announced: a comment's own landing announces its issue, which must not drop it again. Writing one drops it (`commented`). */
  const COMMENTS_KEPT_BY = { areas: [], maxMs: COMMENTS_FRESH_MS } as const;
  const commentsKept = (number: number) => {
    const kept = cache.peek<Comments>(commentsKey(number));
    return kept ? { at: kept.at, comments: kept.value } : undefined;
  };
  async function commentsOf(number: number, total: number): Promise<Comments | null> {
    const connected = options.copy?.() ?? null;
    if (!connected) return null;
    return cache.kept(commentsKey(number), COMMENTS_KEPT_BY, () => readComments(connected.app, number, total));
  }
  async function readComments(app: GithubApp, number: number, total: number): Promise<Comments> {
    let comments: Comments;
    try {
      const { body } = await onGithub(app.get<{ user?: { login?: string } | null; body?: string | null; created_at: string }[]>(
        `/issues/${number}/comments?per_page=${COMMENT_ROWS}`,
      ));
      if (!Array.isArray(body)) throw new Error("GitHub's list of comments was not a list.");
      comments = {
        comments: body.map((comment): Comment => {
          const author = comment.user?.login ?? "Unknown";
          // A comment made from the console is the App's on GitHub, signed with who wrote it; here it is shown as theirs.
          // Only the console's own App: another bot's comment that ends the same way stays that bot's.
          const signed = author === app.login() ? /^([\s\S]*)\n\n_([^_\n]{1,120}), from the Frapp console_\s*$/.exec(comment.body ?? "") : null;
          return { author: signed?.[2] ?? author, body: signed?.[1] ?? comment.body ?? "", at: new Date(comment.created_at) };
        }),
        // The copy knows how many the item has, so this is said only when some really are left out.
        more: total > body.length,
      };
    } catch (error) {
      log(JSON.stringify({ event: "comments_failed", number, reason: (error as Error).message }));
      comments = { problem: "GitHub did not answer." };
    }
    return comments;
  }

  /**
   * An item's comments for its page, which never waits long on GitHub (#6947):
   * comments kept within the minute are shown at once; older ones are shown at
   * once too and read again behind the page; with none kept, the page waits at
   * most `COMMENTS_WAIT_MS`, then says they are loading. A read that lands
   * after its page was sent tells the page to fetch itself again. An agent's
   * get_issue still waits for them (`commentsOf`).
   */
  const commentsReading = new Map<number, Promise<Comments | null>>();
  /** Items whose page was sent without their newest comments, and is told to fetch itself again once they land. */
  const commentsOwed = new Set<number>();
  function commentsSoon(number: number, total: number, isPull: boolean): Promise<Comments | null> {
    const kept = commentsKept(number);
    if (kept && now().getTime() - kept.at < COMMENTS_FRESH_MS) return Promise.resolve(kept.comments);
    let reading = commentsReading.get(number);
    if (!reading) {
      // Outside the page's meter: the page counts only what it waited (below), and the read may outlive it.
      reading = detached(() => commentsOf(number, total)).finally(() => {
        commentsReading.delete(number);
        // A pull request's page listens to "pulls", not "talk" (changes.ts). Comments are on no list: the item's own fact alone.
        if (commentsOwed.delete(number)) announce(live, isPull ? ["pulls"] : ["talk"], number, []);
      });
      commentsReading.set(number, reading);
    }
    // Older ones are shown as they are, and the newer ones are there for the next look; announcing them would wake every
    // open page that listens to talk, each of which could find its own comments old and announce again.
    if (kept) return Promise.resolve(kept.comments);
    let timer: NodeJS.Timeout | undefined;
    // What the page waited is GitHub time, whether or not the read came back in it.
    return onGithub(
      Promise.race([
        reading,
        new Promise<Comments>((resolve) => {
          timer = setTimeout(() => {
            commentsOwed.add(number);
            resolve({ loading: true });
          }, COMMENTS_WAIT_MS);
        }),
      ]).finally(() => clearTimeout(timer)),
    );
  }

  /**
   * What GitHub granted the App, without holding a page for it. The answer is
   * kept by the App, so this waits only while GitHub has never answered, and
   * then for one view in each `GRANTED_RETRY_MS`: the views between are told
   * at once that it is not known, while the question stays asked behind them.
   */
  let grantedWaitedAt = -Infinity;
  /**
   * Health's read of GitHub: it takes the kept answer, and waits at most
   * `HEALTH_WAIT_MS` for a read that is on its way. Past that the page shows
   * what it kept, and the read lands for the next look.
   */
  async function healthSoon(): Promise<Loaded<RepoHealth>> {
    let timer: NodeJS.Timeout | undefined;
    return onGithub(Promise.race([
      github.health(),
      new Promise<Loaded<RepoHealth>>((resolve) => {
        // Past the wait, the answer kept however old (it says how old), else not loaded; the read lands for the next look.
        timer = setTimeout(() => resolve(github.last?.() ?? { data: null, syncedAt: null, problem: null }), HEALTH_WAIT_MS);
      }),
    ]).finally(() => clearTimeout(timer)));
  }
  async function grantedSoon(app: GithubApp): Promise<Granted | null> {
    const wait = now().getTime() - grantedWaitedAt >= GRANTED_RETRY_MS ? GRANTED_WAIT_MS : 0;
    let timer: NodeJS.Timeout | undefined;
    const granted = await onGithub(
      Promise.race([
        app.allowed(),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), wait);
        }),
      ]).finally(() => clearTimeout(timer)),
    );
    if (granted === null && wait > 0) grantedWaitedAt = now().getTime();
    return granted;
  }

  /** Whether a change can be made from the console now: connected, and granted write on issues by GitHub's own account of it. */
  async function writing(): Promise<Writing> {
    const connected = options.copy?.() ?? null;
    if (!connected && githubState() === "connecting") return { can: false, why: "The console is starting and is not connected to GitHub yet", starting: true };
    if (!connected) return { can: false, why: "The console is not connected to GitHub" };
    const granted = await grantedSoon(connected.app);
    // GitHub not answering yet (first thing after a restart, or a slow moment) is a wait, not a refusal: the agent is told to send it again.
    if (granted === null) return { can: false, why: "GitHub has not said what the console may do", starting: true };
    return granted.issues === "write" ? { can: true, why: "" } : { can: false, why: "The console's GitHub App can read issues but not write them" };
  }

  /** The name written on what a person files: the allowlist's where it gives one, else the one the tracker already knows the account by. */
  const askerName = async (who: { githubId: number; login: string }) => config.allowlist.find((account) => account.id === who.githubId)?.name ?? (await nameFor(db, who.login));

  const actsKept = new WeakMap<GithubApp, Acts>();
  const actsOf = (app: GithubApp) => {
    let acts = actsKept.get(app);
    if (!acts) actsKept.set(app, (acts = createActs({ db, app, now, log })));
    return acts;
  };

  const starts = createStarts({ db, fire: options.fire ?? createFire({ fetchImpl }), key: options.startKey ?? (() => null), now });
  /**
   * The sidebar, kept per person a few seconds and dropped the moment anything
   * it shows is announced as changed. Every page and every live refetch draws
   * it, so tabs that fetch themselves again at once after one change share one
   * read. Its ready-to-merge count is one count of the saved rows (item-now.ts)
   * when they can be trusted.
   */
  const sidebarKey = (person: Person) => `sidebar:${person.githubId}:${person.owner}`;
  const SIDEBAR_KEPT_BY: KeptBy = { areas: SIDEBAR_DROPS, maxMs: Math.min(SIDEBAR_KEPT_MS, options.keptMs ?? KEPT_MS) };
  /**
   * How long an answer made from the sidebar last read for `key` stands: until its soonest agent's symbol lapses (pages.ts
   * `SidebarAgent.until`), within the ceiling. `held` is the kept answer this ceiling is for (the sidebar itself, or the
   * shell's JSON made from it), whose own moment it is counted from.
   */
  const sidebarKeptBy = (key: string, held = key): KeptBy => {
    const last = cache.peek<Sidebar>(key);
    const ceiling = SIDEBAR_KEPT_BY.maxMs ?? KEPT_MS;
    if (!last || ceiling <= 0) return SIDEBAR_KEPT_BY;
    return { ...SIDEBAR_KEPT_BY, maxMs: sidebarCeiling(last.value.agents, cache.peek(held)?.at ?? last.at, ceiling) };
  };
  const sidebar = (session: Session) => {
    const person = personFor(config, session);
    const key = sidebarKey(person);
    return cache.kept(key, sidebarKeptBy(key), () => readSidebar({ db, cards, ...(saved ? { saved: saved.settled } : {}) }, person, now()));
  };

  /** `GET /shell.json`: what the React sidebar shows (web/shell/sidebar.tsx), from the same kept read as the server pages' sidebar. */
  async function shellData(session: Session): Promise<ShellData> {
    const read = await sidebar(session);
    return {
      login: session.login,
      work: read.work,
      incident: read.incident ?? false,
      agents: read.agents.map(({ id, label, on, words, symbol, needsPerson }) => ({ id, label, on, words, symbol, needsPerson })),
      moreAgents: read.moreAgents,
    };
  }

  const live = options.live ?? createLive({ log });
  // First of everything that hears a change: what was kept from before it is stale before anything reads again.
  onAnnounce(live, (change) => cache.heard(change));
  // The start queue every start but a test goes through (queue.ts, #7018), and the cards whose yes adds a build to it.
  const queue = createQueue({ db, starts, now, log, changed: () => announce(live, ["agents", "plans"]) });
  const cards = createCards({ db, queue, now, log });
  if (options.runQueue) {
    runQueueOn(queue, live);
    // Every five minutes: an `ask` answer its asking session never took, and that session has stopped, starts a resume that
    // picks the work up (#6887 step 2b, cards.ts `sweep`). An answer pressed after the asker stopped resumes at once.
    setInterval(
      () =>
        void cards
          .sweep()
          .then((done) => {
            if (done.some((one) => one.state !== "none")) announce(live, ["cards", "agents"]);
          })
          .catch((error: unknown) => log(JSON.stringify({ event: "resume_sweep_failed", reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" }))),
      RESUME_SWEEP_MS,
    ).unref();
    // Every minute: scheduled jobs that are due join the start queue, and job runs that ended are recorded on the
    // heartbeat issue (jobs.ts, #7584). A scheduled run is asked by the owner, who turns jobs on.
    const owner = config.allowlist[0];
    setInterval(() => {
      const at = now();
      const app = options.copy?.()?.app ?? null;
      const failed = (event: string) => (error: unknown) => log(JSON.stringify({ event, reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" }));
      // Two passes, each on its own: a failed tick does not keep ended runs from being recorded.
      if (owner)
        void tickJobs({ db, queue, owner: { githubId: owner.id, login: owner.login }, now: at, log })
          .then((ticked) => {
            if (ticked.queued.length || ticked.skipped.length) announce(live, ["agents"]);
          })
          .catch(failed("jobs_tick_failed"));
      // Without GitHub the records wait: each run, and each saved or skipped schedule, is recorded once the console can comment.
      if (app) {
        const post = async (issue: number, body: string) => void (await app.send("POST", `/issues/${issue}/comments`, { body }));
        void recordRuns({ db, now: at, log, post }).catch(failed("jobs_record_failed"));
        void recordSchedules({ db, log, post }).catch(failed("jobs_schedule_failed"));
      }
    }, JOBS_TICK_MS).unref();
    // A silent account gets a test from the console by itself (#7347), so one that hit its limit comes back after the reset
    // without a press. The test's check-in announces "agents", which nudges the queue above.
    setInterval(
      () =>
        void sendDueTests({ db, starts, now: now(), log, allowed: (githubId) => config.allowlist.some((account) => account.id === githubId) })
          .then((made) => {
            if (made.length) announce(live, ["agents"]);
          })
          .catch((error: unknown) => log(JSON.stringify({ event: "wake_tests_failed", reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" }))),
      WAKE_TICK_MS,
    ).unref();
  }
  // Saved state (item-now.ts): each issue's and pull request's state, written when it changes. Worked out in full once at boot.
  const saved: SavedState | null = options.savedState === false ? null : createSavedState({ db, now, log });
  if (saved) {
    onAnnounce(live, (change) => saved.heard(change));
    void saved.refresh();
  }
  const liveRoute = createLiveRoute({ config, live, contentSecurityPolicy: SECURITY_HEADERS["Content-Security-Policy"] ?? "", send });

  const door = createDoor({
    config,
    db,
    now,
    log,
    fetchImpl,
    secure,
    contentSecurityPolicy: SECURITY_HEADERS["Content-Security-Policy"] ?? "",
    live,
    send,
    redirect,
    readBody,
    requireCsrf,
    writing,
    comments: commentsOf,
    commented: (number) => cache.drop(commentsKey(number)),
    acts: () => {
      const connected = options.copy?.() ?? null;
      return connected ? actsOf(connected.app) : null;
    },
    askerName,
    starts,
    queue,
    cards,
    staging: options.staging,
    ...(options.team ? { team: options.team } : {}),
    keptJson,
    wantsJson,
    // The agents' read tools (tools-reads.ts, #7762): each key as this process holds it, never handed to an agent.
    reads: {
      fetch: fetchImpl,
      async sentryToken() {
        return options.sentryToken?.() ?? (await providerKeys.read("sentry"))?.key ?? null;
      },
      async posthog() {
        const kept = await providerKeys.read("posthog");
        return kept?.host ? { key: kept.key, host: kept.host } : null;
      },
    },
  });

  const playbook = createPlaybook({ db, now, json, send, keptJson, requireCsrf });

  const newIssue = async (response: ServerResponse, session: Session, status: number, form: IssueForm = EMPTY_FORM, problem = "") => {
    const [choices, asker] = await Promise.all([issueChoices(db), askerName(session)]);
    return send(response, status, newIssuePage(session, choices, asker, form, problem));
  };

  /** The Fix buttons of these pull requests, with what came of a press in the button's place (#7182, presses.ts). */
  const fixesWithPresses = async (pulls: Parameters<typeof fixViews>[1], at: Date) => {
    // Every open one: a fix's chip stays after its push has cleared what needed it, saying Pushed until its start ends.
    const open = pulls.filter((pull) => pull.state === "open");
    return fixViews(db, pulls, at, open.length ? await pressesOn(db, open.map((pull: PullKey) => ({ kind: "chore" as const, issue: pull.number })), at, () => starts.accounts()) : undefined);
  };
  /** An item's page. A `problem` is what was not done, said in the frame's notice line (notice.ts). */
  const showItem = async (response: ServerResponse, viewer: Session, status: number, found: Item, { problem, ...said }: { problem?: string; draft?: string; confirm?: Confirm } = {}) => {
    const session: Viewer = refusedFor(viewer, problem);
    const reading = response.req.method === "GET";
    const facts = async () => {
      const [talk, stall, fixes] = await Promise.all([
        itemTalk(db, found, now()),
        found.isPull ? null : stallOf(db, found.number),
        // "Fix conflicts" / "Fix checks" (#7052): on a pull request's own page, and on an issue's pull request strip.
        found.isPull
          ? fixTarget(db, found.number).then((target) => fixesWithPresses(target ? [target] : [], now()))
          : fixesWithPresses(found.pulls.map((pull) => fixPullOf({ ...pull, author: pull.author ?? "" })), now()),
      ]);
      return { talk, stall, fixes };
    };
    // What the page reads is independent, so it is read together; only the Agents section waits on the talk it draws. Its talk, stall
    // and fixes are kept until the item or what it shows changes; a page that answers a form reads them fresh.
    const [{ talk, stall, fixes }, comments, write] = await Promise.all([
      reading ? cache.kept(`item-facts:${found.number}`, { areas: ITEM_DROPS, issue: found.number }, facts) : facts(),
      // A page that answers a form does not fetch itself again (`send`), so it waits for its comments as before.
      found.comments > 0 ? (reading ? commentsSoon(found.number, found.comments, found.isPull) : commentsOf(found.number, found.comments)) : null,
      writing(),
    ]);
    // One Agents section: what was started on the issue and the agents at work on it, with the way to start the next (start-pages.ts),
    // and the line at the top that says what is happening now (issue-now.ts), read with it.
    const agents = found.isPull ? null : await startRoutes.forIssue(session, found, talk.agents, stall, reading);
    send(
      response,
      status,
      itemPage(session, found, comments, now(), write, {
        ...said,
        notes: talk.notes,
        agents: agents?.html ?? "",
        now: agents?.now ?? null,
        stall,
        fixes,
      }),
    );
  };

  const providerKeys = createConnections({ db, key: options.connectionKey ?? (() => null), fetchImpl, now });
  const connectRoutes = createConnectRoutes({
    db,
    connections: providerKeys,
    now,
    redirect,
    requireCsrf,
    isOwner: (githubId) => config.allowlist[0]?.id === githubId,
    changed: (provider) => options.connectionsChanged?.(provider),
    send,
    json,
    wantsJson,
  });

  // The official Claude CLI on this machine, which keeps each account's meter sign-in (#7467).
  const claudeCli = options.cli ?? cliFromEnv();
  const meterConnect = createMeterConnectRoutes({
    db,
    cli: claudeCli,
    accounts: () => starts.accounts(),
    requireCsrf,
    json,
    changed: () => announce(live, ["agents"]),
    now,
    async test(account, by) {
      try {
        const started = await starts.start({ kind: "test", issue: null, account, by });
        await audit(db, "agent_started", by, { start: started.id, kind: "test", account: started.account });
        return { id: started.id };
      } catch (error) {
        if (!(error instanceof NotStarted)) throw error;
        return { refused: error.message };
      }
    },
  });

  const startRoutes = createStartRoutes({
    db,
    starts,
    queue,
    log,
    cards,
    now,
    send,
    json,
    keptJson,
    keptForIssue: (key, issue, read) => cache.kept(key, { areas: ITEM_DROPS, issue }, read),
    wantsJson,
    redirect,
    requireCsrf,
    showIssue: (response, session, status, found, said) => showItem(response, session, status, found, said),
    // The Work page's pull requests (#7420): drafts too, and which open ones draw Fix, are being fixed, or show what came of a press (#7182).
    openPulls: async (at) => {
      const board = await pullBoard(db, at);
      return { pulls: [...board.open, ...board.drafts], fixes: await fixesWithPresses(board.open.map(fixPullOf), at), readAt: board.readAt };
    },
    isOwner: (githubId) => config.allowlist[0]?.id === githubId,
    // The Stitch track's presses (#7758): Turn into issue files through the App, and a review goes only to an account whose
    // login may write, read from GitHub at most once a day per login.
    stitch: {
      acts: () => {
        const connected = options.copy?.() ?? null;
        return connected ? actsOf(connected.app) : null;
      },
      askerName,
      refreshWriters: async () => {
        const connected = options.copy?.() ?? null;
        if (!connected) return;
        const logins = (await starts.accounts()).map((account) => account.login);
        await refreshWriters(
          db,
          logins,
          async (login) => {
            try {
              return mayWrite((await connected.app.get<{ permission?: string; role_name?: string }>(`/collaborators/${encodeURIComponent(login)}/permission`)).body);
            } catch (error) {
              // Not a collaborator at all: GitHub answers 404.
              if (error instanceof GithubRefused && error.status === 404) return false;
              throw error;
            }
          },
          now(),
          log,
        );
      },
    },
  });

  const cardRoutes = createCardRoutes({
    config,
    db,
    cards,
    now,
    acts: () => {
      const connected = options.copy?.() ?? null;
      return connected ? actsOf(connected.app) : null;
    },
    askerName,
    send,
    redirect,
    requireCsrf,
    showIssue: (response, session, status, found, said) => showItem(response, session, status, found, said),
    json,
    keptJson,
    wantsJson,
  });

  const roadmapRoutes = createRoadmapRoutes({
    config,
    db,
    queue,
    now,
    ...(saved ? { saved: saved.stuckSettled } : {}),
    json,
    redirect,
    requireCsrf,
    keptJson,
    acts: () => {
      const connected = options.copy?.() ?? null;
      return connected ? actsOf(connected.app) : null;
    },
    askerName,
    filing: writing,
    log,
  });

  /**
   * Every change a person makes from the console. The form's token and
   * origin are checked before anything else is read from it; GitHub makes
   * the change; and the person lands on the page that shows it. A refusal
   * comes back on the same page, with what was typed still there.
   */
  async function act(request: IncomingMessage, response: ServerResponse, session: Session, path: string) {
    // A page opened before the addresses moved (#6861) still sends to the old ones, so both are taken.
    const one = /^(?:\/work)?\/(issues|pulls)\/(\d{1,9})\/(comment|priority|backlog|close|reopen)$/.exec(path);
    const filing = path === "/issues/new" || path === "/work/new";
    if (!filing && !one) throw new HttpError(404, "There is no such page.");
    const form = await requireCsrf(request, session, MAX_WRITE_BYTES);
    const connected = options.copy?.() ?? null;
    if (!connected) throw new HttpError(403, "The console is not connected to GitHub, so nothing can be changed from here.");
    const acts = actsOf(connected.app);
    const asker: Asker = { githubId: session.githubId, login: session.login, name: await askerName(session) };
    const field = (name: string) => form.get(name) ?? "";

    if (!one) {
      const typed: IssueForm = {
        title: field("title"),
        text: field("text"),
        where: field("where") === "backlog" ? "backlog" : "triage",
        priority: field("priority"),
        area: field("area"),
        kind: field("kind"),
        epic: field("epic"),
      };
      try {
        // Everything typed is checked where the issue is made, so the console's buttons and anything else that files one answer to the same rules.
        const { number, already } = await acts.createIssue(asker, {
          title: typed.title,
          text: typed.text,
          priority: typed.priority || null,
          triage: typed.where === "triage",
          area: typed.area || null,
          kind: typed.kind || null,
          // Not a number reads as no such epic.
          epic: typed.epic ? Number(typed.epic) : null,
        });
        const to = done(hrefOf({ isPull: false, number }), "filed", { n: number });
        return redirect(response, already ? again(to) : to);
      } catch (error) {
        if (error instanceof NotValid) return newIssue(response, session, 422, typed, error.message);
        log(JSON.stringify({ event: "write_failed", what: "issue_created", reason: (error as Error).message }));
        return newIssue(response, session, 502, typed, refusalWords(error));
      }
    }

    const number = Number(one[2]);
    const what = one[3] as "comment" | "priority" | "backlog" | "close" | "reopen";
    const found = await readItem(db, number);
    // Only a comment can be made on a pull request; everything else here is an issue's.
    if (!found || found.isPull !== (one[1] === "pulls") || (found.isPull && what !== "comment")) throw new HttpError(404, "There is no such page.");
    try {
      if (what === "comment") {
        await acts.comment(asker, number, field("text"));
        cache.drop(commentsKey(number));
      } else if (what === "priority") {
        const priority = field("priority");
        if (priority !== "none" && !isPriority(priority)) throw new NotValid("That priority is not one the tracker has.");
        await acts.setPriority(asker, number, priority === "none" ? null : priority);
      } else if (what === "backlog") {
        await acts.toBacklog(asker, number);
      } else if (what === "close") {
        const reason = field("reason");
        if (reason !== "completed" && reason !== "not_planned") throw new NotValid("That is not a way to close an issue.");
        await acts.close(asker, number, reason);
      } else {
        await acts.reopen(asker, number);
      }
      const code = ({ comment: "commented", priority: "priority_set", backlog: "to_backlog", close: "closed", reopen: "reopened" } as const)[what];
      // A priority set from the Roadmap's To triage (#7646) is said there, on its row: the page asks for JSON.
      if (what === "priority" && wantsJson(request)) return json(response, 200, { notice: NOTICES.priority_set.done.replace("#N", `#${number}`) } satisfies RoadmapAnswer);
      return redirect(response, done(hrefOf(found) + (what === "comment" ? "#comments" : ""), code, { n: number }));
    } catch (error) {
      const draft = what === "comment" ? { draft: field("text") } : {};
      if (what === "priority" && wantsJson(request)) {
        if (!(error instanceof NotValid)) log(JSON.stringify({ event: "write_failed", what, number, reason: (error as Error).message }));
        return json(response, error instanceof NotValid ? 422 : 502, { problem: error instanceof NotValid ? error.message : refusalWords(error) } satisfies RoadmapAnswer);
      }
      if (error instanceof NotValid) return showItem(response, session, 422, found, { problem: error.message, ...draft });
      log(JSON.stringify({ event: "write_failed", what, number, reason: (error as Error).message }));
      return showItem(response, session, 502, found, { problem: refusalWords(error), ...draft });
    }
  }

  /** Issues, one pull request and Find, all read from the console's own copy of GitHub. */
  async function work(response: ServerResponse, session: Session, url: URL) {
    const path = url.pathname;
    // The issues list is the Roadmap's All issues tab (#7181): an old link lands there with its filters.
    if (path === "/issues") return redirect(response, issuesHref(issueQuery(url.searchParams)));
    if (path === "/issues/related.json") {
      const results = (await related(db, (url.searchParams.get("title") ?? "").slice(0, 300))).map((one) => ({ number: one.number, title: one.title, href: hrefOf(one) }));
      return send(response, 200, JSON.stringify({ results }), {}, "application/json");
    }
    if (path === "/issues/new") {
      // Without the means to file one, the board says why on its greyed button.
      if (!(await writing()).can) return redirect(response, issuesHref({}));
      return newIssue(response, session, 200);
    }
    if (path === "/find.json") {
      const text = (url.searchParams.get("q") ?? "").slice(0, 120);
      // The kinds are the table's (web/routes.ts), so the page's chips and this read cannot disagree.
      const kind: FindKind = findKind(url.searchParams.get("kind"));
      // The same for everyone who asks the same question, so it is kept once for them all.
      return keptJson(response.req, response, findRead(new URLSearchParams({ q: text, kind })), "anyone", async (): Promise<FindData> => {
        const found = await find(db, text, kind);
        return {
          results: found.map((result) => ({
            number: result.number,
            title: result.title,
            pull: result.isPull,
            word: wordOf(result),
            symbol: symbolOf(result),
            href: hrefOf(result),
          })),
        };
      });
    }
    const one = /^\/(issues|pulls)\/(\d{1,9})$/.exec(path);
    if (!one) throw new HttpError(404, "There is no such page.");
    const number = Number(one[2]);
    const found = await cache.kept(`item:${number}`, { areas: ITEM_DROPS, issue: number }, () => readItem(db, number));
    if (!found) throw new HttpError(404, "The console's copy of GitHub has no such issue or pull request.");
    // "#6506" in a body is a link to an issue's address; a pull request answers at its own.
    if (found.isPull !== (one[1] === "pulls")) return redirect(response, hrefOf(found));
    return showItem(response, session, 200, found);
  }

  async function handle(request: IncomingMessage, response: ServerResponse, meter: Meter) {
    const started = Date.now();
    try {
      await route(request, response);
    } catch (error) {
      if (response.headersSent) {
        response.destroy();
      } else if (error instanceof Replayed) {
        // The same form again: where the first one went, saying it was already done. A React page's write asks for JSON.
        // A first that said nowhere (a React page's write, #7787) leaves the page where it is.
        if (wantsJson(request)) json(response, 200, { again: true, ...(error.location ? { href: error.location } : {}) });
        else redirect(response, again(error.location ?? "/"));
      } else if (error instanceof StillWorking || error instanceof OutcomeUnknown) {
        if (wantsJson(request)) json(response, 409, { problem: error.message });
        else send(response, 409, messagePage(error instanceof StillWorking ? "Already sent" : "Sent before", error.message));
      } else if (error instanceof HttpError) {
        send(response, error.status, messagePage(error.status === 404 ? "Not found" : "Not allowed", error.message));
      } else {
        // A database outage lands here: say so plainly and keep the detail in the log.
        log(JSON.stringify({ event: "request_failed", reason: (error as Error).message }));
        send(response, 503, messagePage("Unavailable", "The console can't reach its database right now."));
      }
    }
    // The request's split is read before the settle below: that write comes after the answer and is not the page's time.
    const fields = logFields(meter);
    // The form's one-time value, settled now that its work has ended, however the answer reached the browser, or did not.
    const claimed = claims.get(request);
    if (claimed) {
      const outcome = outcomeOf({ headersSent: response.headersSent, status: response.statusCode, location: sentLocation.get(response) ?? null, json: sentJson.get(response) ?? null });
      // A failure here leaves the row pending: a repeat waits, and after two minutes is told to look first.
      await detached(() => claimed.finish(outcome)).catch((error: unknown) => log(JSON.stringify({ event: "once_failed", reason: (error as Error).message })));
    }
    // The path only: a query string can carry a sign-in code.
    const path = (request.url ?? "/").split("?")[0] ?? "/";
    // A page fetched again because something changed says so (script.ts), so the log can tell it from a click.
    const live = request.headers["x-console-live"] === "1";
    const ms = Date.now() - started;
    log(JSON.stringify({ event: "request", method: request.method, path, status: response.statusCode, ms, ...fields, ...(live ? { live } : {}) }));
    // Health › Speed is of pages and their JSON reads: what a person, or their open tab, waits on. Not a stream, a file or a machine's probe.
    // Only a signed-in person's: a stranger's requests would push them out and put words of the stranger's choosing on Health.
    // A 304 is a JSON read the browser already held, answered before anything is read: not a load anyone waited on.
    if (meter.signedIn && meter.page && request.method === "GET" && response.statusCode !== 304) {
      timings.record({ path: pathPattern(path), ms, queries: meter.queries });
    }
  }

  // Each request runs in its own meter, which the database and GitHub calls made for it add to.
  return (request: IncomingMessage, response: ServerResponse) =>
    metered((meter) => handle(request, response, meter), { reading: request.method === "GET" || request.method === "HEAD" });
}
