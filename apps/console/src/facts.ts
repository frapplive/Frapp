/**
 * The glossary in code (#7175, step 1 of #7174): the one module that decides
 * the state of an issue, a pull request, a plan, a start and an account, and
 * what "Stuck" means, in the words of #7174's glossary. Every page and tool
 * that says where something stands asks here, so a word has one meaning.
 *
 * Pure: it takes records the readers already loaded (work.ts, stalls.ts,
 * agent-talk.ts, starts.ts) and answers. No database, no HTML, and no import
 * that runs, so any file may import it. The words a person or an agent reads
 * are the tables here; a page imports one and never retypes a word.
 */

// ── Shared ───────────────────────────────────────────────────────────────────

/** A status symbol (http/pages.ts draws it). */
export type Symbol = "ok" | "wt" | "bad" | "run" | "hand" | "idle" | "dr" | "mg" | "off";

const HOUR = 3_600_000;

/**
 * The flag time when nobody has set one (settings.ts `stall_flag_hours`): how
 * long an agent may go without activity before it is stuck. A claim and a
 * session are called stuck by this one number.
 */
export const DEFAULT_FLAG_HOURS = 3;

/**
 * How recently a session must have called the console to count as live
 * (#6950): the one test for the running symbol, an issue's Now line, the
 * confirm before a second start on a page, and `start_agent`'s `again`.
 * Agents call often while they work, but a long build step can go silent, so
 * this is one number, easy to change.
 */
export const LIVE_MINUTES = 10;

/** True while the last call is under `LIVE_MINUTES` old. */
export const isLive = (lastSeenAt: Date, now: Date, minutes: number = LIVE_MINUTES) => now.getTime() - lastSeenAt.getTime() < minutes * 60_000;

/** True when there has been no call for the flag time: `hours`, or `DEFAULT_FLAG_HOURS` when left out. */
export const pastFlagTime = (lastSeenAt: Date, now: Date, hours: number = DEFAULT_FLAG_HOURS) => now.getTime() - lastSeenAt.getTime() >= hours * HOUR;

// ── Issue ────────────────────────────────────────────────────────────────────

export type Label = { name: string; color: string };

/** Where an issue stands. The first five are open; the last two are closed. */
export type WorkState = "in_review" | "in_progress" | "backlog" | "triage" | "parked" | "done" | "dropped";

export const STATE_WORD: Record<WorkState, string> = {
  in_review: "In review",
  in_progress: "In progress",
  backlog: "Backlog",
  triage: "Triage",
  parked: "Parked",
  done: "Done",
  dropped: "Not planned",
};

/** The label each board state is kept as on GitHub. The Backlog is the one without a label. */
export const STATE_LABEL = { triage: "triage", backlog: null, in_progress: "in-progress", in_review: "in-review" } as const;

/**
 * An issue's state, from the labels the tracker's board is made of
 * (docs/ci-cd/github-pm.md). `parked` is a hold on top of a state: it hides
 * an issue from the backlog and from triage, never work already under way.
 */
export function stateOf(row: { state: string; state_reason: string | null; labels: readonly Pick<Label, "name">[] }): WorkState {
  if (row.state !== "open") return row.state_reason === "not_planned" || row.state_reason === "duplicate" ? "dropped" : "done";
  const has = new Set(row.labels.map((label) => label.name));
  if (has.has(STATE_LABEL.in_review)) return "in_review";
  if (has.has(STATE_LABEL.in_progress)) return "in_progress";
  if (has.has("parked")) return "parked";
  if (has.has(STATE_LABEL.triage)) return "triage";
  return "backlog";
}

/** The symbol each state is drawn with: the pages', and the one saved with it (item-now.ts). */
export const STATE_SYMBOL: Record<WorkState, Symbol> = {
  in_review: "wt",
  // Held, not necessarily being worked on this minute: a still mark, never the spinner (#6950).
  in_progress: "hand",
  backlog: "idle",
  triage: "dr",
  parked: "off",
  done: "ok",
  dropped: "off",
};

/** What `blockedBy` reads of an issue. */
export interface BlockFacts {
  number: number;
  title: string;
  /** Read only when `textBlockers` is not stored yet: what blocks an issue is read without its body (#7776). */
  body: string | null;
  /** The issues GitHub's issue-dependency "blocked by" links name (the copy's `blocked_by`). */
  links: readonly number[];
  /** `textBlockers` of its title and body as the copy stored them (`text_blockers`); null or left out works them out from `body`. */
  named?: readonly number[] | null;
}

/**
 * The issues an item's own words name as blocking it, in order: each `#N` on a body line that starts "Blocked by", then
 * the `#N` of a title that starts "After #N". Worked out when the copy stores an item (`text_blockers`, #7776).
 */
export function textBlockers(title: string, body: string | null): number[] {
  const found: number[] = [];
  for (const line of (body ?? "").split("\n")) {
    // A list mark, a quote or bold around the words may come first: "- **Blocked by:** #1, #2".
    if (!/^[\s>*_\-+]*blocked by\b/i.test(line)) continue;
    // "owner/repo#12" is another repository's issue, whose number here would name something else.
    for (const match of line.matchAll(/(?<![\w./-])#(\d+)\b/g)) found.push(Number(match[1]));
  }
  const after = /^\s*(?:\[[^\]]*\]\s*)?after\s+#(\d+)\b/i.exec(title);
  if (after) found.push(Number(after[1]));
  return [...new Set(found)];
}

/**
 * Every issue an issue says it waits for, open or closed (#7181), in the order
 * it names them: GitHub's "blocked by" links, then each `#N` on a body line
 * that starts "Blocked by", then the `#N` of a title that starts "After #N".
 */
export function blockersNamed(issue: BlockFacts): number[] {
  const text = issue.named ?? textBlockers(issue.title, issue.body);
  return [...new Set([...issue.links, ...text])].filter((number) => number !== issue.number);
}

/**
 * The one rule for what still blocks an issue (#7181): the issues it waits for
 * that are still open. An issue with any is never offered as next, a start of
 * it is refused, and a row on Work on it waits. `isOpen` answers from the copy of
 * GitHub: a number it does not hold (deleted, or another repository's) blocks nothing.
 */
export function blockedBy(issue: BlockFacts, isOpen: (number: number) => boolean): number[] {
  return blockersNamed(issue).filter(isOpen);
}

/** What follows the first blocker when a row says them: "", " and #6452", or " and 8 more". */
export function blockersRest(blockers: readonly number[]): string {
  if (blockers.length <= 1) return "";
  return blockers.length === 2 ? ` and #${blockers[1]}` : ` and ${blockers.length - 1} more`;
}

/** "#6451", "#6451 and #6452", or "#6451 and 8 more": the open blockers, as a row says them. */
export const blockersWords = (blockers: readonly number[]) => (blockers.length ? `#${blockers[0]}${blockersRest(blockers)}` : "");

/** Why a start of a blocked issue is refused (#7181). */
export const blockedRefusal = (issue: number, blockers: readonly number[]) => `#${issue} is blocked by ${blockersWords(blockers)}, still open. It can start once ${blockers.length === 1 ? "it closes" : "they close"}.`;

// ── Pull request ─────────────────────────────────────────────────────────────

/** How the copy's row of a pull request stands: an open one is ready for review or a draft; a closed one was merged or not. */
export type PullState = "open" | "draft" | "merged" | "closed";

export const PULL_SYMBOL: Record<PullState, Symbol> = { open: "wt", draft: "dr", merged: "mg", closed: "off" };

export const PULL_WORD: Record<PullState, string> = { open: "Open", draft: "Draft", merged: "Merged", closed: "Closed, not merged" };

export const pullStateOf = (row: { state: string; draft: boolean; merged_at: unknown }): PullState => (row.merged_at ? "merged" : row.state !== "open" ? "closed" : row.draft ? "draft" : "open");

/**
 * What the copy holds about a pull request's way to a merge, as last read
 * from GitHub (src/github-pulls.ts). A part that could not be read is null.
 */
export interface PullFacts {
  headRef: string | null;
  baseRef: string | null;
  additions: number;
  deletions: number;
  files: number;
  /** GitHub's answer on whether it merges into its base without a conflict; null until it has said. */
  mergeable: boolean | null;
  /** GitHub's own word for whether it may merge: clean, unstable, blocked, behind, dirty, draft, has_hooks, unknown. */
  mergeableState: string;
  /** GitHub has been told to merge it by itself once it may. */
  autoMerge: boolean;
  /** The check runs on its newest commit, skipped ones left out. */
  checks: { total: number; passed: number; failed: number; running: number; failedNames: string[] } | null;
  review: "approved" | "changes_requested" | "none" | null;
  inQueue: boolean | null;
  readAt: Date;
}

export interface Readiness {
  state: "ready" | "queued" | "not_ready";
  /** Why it is not ready, what stops it before what it waits for. Empty unless it is not ready. */
  reasons: string[];
  /** Something has to be done before it can merge (a failed check, a conflict, changes asked for); false when it only waits. */
  stopped: boolean;
}

/** It conflicts with its base: GitHub's answer, or its word for one, which can say so before the answer is worked out again. */
export const conflictsOf = (facts: PullFacts): boolean => facts.mergeable === false || facts.mergeableState === "dirty";

/** The words GitHub uses for a pull request it would merge if asked. */
const MAY_MERGE = new Set(["clean", "unstable", "has_hooks"]);

/**
 * Whether an open pull request can merge, and why not when it cannot.
 *
 * GitHub's own verdict (`mergeable_state`) is what knows the rules on the
 * base branch, which the console cannot read; the reasons come from the
 * facts the copy holds. The console is the stricter of the two on one
 * point: a failed or running check holds "ready" back even where GitHub
 * would merge anyway, because the check is not one the branch requires.
 */
export function readinessOf(facts: PullFacts | null): Readiness {
  if (!facts) return { state: "not_ready", reasons: ["Not read from GitHub yet"], stopped: false };
  if (facts.inQueue) return { state: "queued", reasons: [], stopped: false };
  const base = facts.baseRef ?? "main";
  const stops: string[] = [];
  const waits: string[] = [];
  if (conflictsOf(facts)) stops.push(`Conflicts with ${base}`);
  // A stacked pull request runs no CI and would merge into the branch below it, never reaching main, so it waits
  // until GitHub retargets it (AGENTS.md § Stacked pull requests).
  if (base !== "main") waits.push(`Stacked on ${base}: waits until it targets main`);
  const checks = facts.checks;
  if (checks && checks.failed > 0) stops.push(`${checks.failed} of ${checks.total} checks failed`);
  else if (checks && checks.running > 0) waits.push(`Checks running, ${checks.passed} of ${checks.total} passed`);
  else if (checks && checks.total === 0) waits.push("Checks have not started");
  // What could not be read is not taken as passed: GitHub calls a pull request with a failed check it does not
  // require "unstable", which it would merge.
  else if (!checks) waits.push("Checks were not read");
  if (facts.review === null) waits.push("Its review was not read");
  if (facts.review === "changes_requested") stops.push("Changes asked for");
  if (facts.mergeableState === "behind") waits.push(`Behind ${base}`);
  if (stops.length + waits.length === 0 && !MAY_MERGE.has(facts.mergeableState)) {
    waits.push(facts.mergeable === null ? "GitHub has not said whether it can merge" : `Held by a rule on ${base}`);
  }
  return stops.length + waits.length === 0 ? { state: "ready", reasons: [], stopped: false } : { state: "not_ready", reasons: [...stops, ...waits], stopped: stops.length > 0 };
}

/**
 * Where a pull request stands, in the glossary's words. Ready to merge is
 * green, review-clean and not in the merge queue; needs a fix is a conflict,
 * a failed check or changes asked for; open only waits (checks running, a
 * stack below it, not read yet).
 */
export const PULL_NOW = ["ready_to_merge", "merge_queue", "needs_fix", "open", "draft", "merged", "closed"] as const;
export type PullNow = (typeof PULL_NOW)[number];

export const PULL_NOW_WORD: Record<PullNow, string> = {
  ready_to_merge: "Ready to merge",
  merge_queue: "Merge queue",
  needs_fix: "Needs a fix",
  open: "Open",
  draft: "Draft",
  merged: "Merged",
  closed: "Closed, not merged",
};

/** The one state of a pull request, with why it is not ready when it is open and is not. */
export function pullNow(pull: { state: PullState; facts: PullFacts | null }): { state: PullNow; reasons: string[] } {
  if (pull.state !== "open") return { state: pull.state, reasons: [] };
  const ready = readinessOf(pull.facts);
  if (ready.state === "ready") return { state: "ready_to_merge", reasons: [] };
  if (ready.state === "queued") return { state: "merge_queue", reasons: [] };
  return { state: ready.stopped ? "needs_fix" : "open", reasons: ready.reasons };
}

/** True for a pull request that is ready to merge: the one test behind every "ready" count. */
export const isReadyToMerge = (pull: { state: PullState; facts: PullFacts | null }) => pullNow(pull).state === "ready_to_merge";

/** A pull request as an agent's state and an issue's top row read it: where it stands and its way to a merge. */
export interface PullAt {
  number: number;
  title: string;
  state: PullState;
  /** The issues its body says it closes. */
  closes: number[];
  mergedAt: Date | null;
  /** The branch it is made from, when its details were ever read. */
  headRef: string | null;
  facts: PullFacts | null;
  /** Who opened it: a GitHub login. */
  author?: string;
}

/** What one pull request's checks say, in a few words: "checks passing", "checks failed: lint, test". */
export function checksWords(pull: Pick<PullAt, "facts">): string {
  const checks = pull.facts?.checks;
  if (!pull.facts) return "not read yet";
  if (!checks) return "checks not read";
  if (checks.failed > 0) return `checks failed: ${checks.failedNames.join(", ") || `${checks.failed} of ${checks.total}`}${checks.failed > checks.failedNames.length && checks.failedNames.length ? " and more" : ""}`;
  if (checks.running > 0) return "checks running";
  if (checks.total === 0) return "checks not started";
  return "checks passing";
}

/** Who acts next: the agent, the person it acts for or who answers its plan, the owner (a merge), or nobody. */
export type Who = "agent" | "person" | "owner" | null;

type Tone = "plain" | "good" | "warn" | "bad";

/** One open pull request's state: what an issue's top row and an agent's sentence both say. */
export function openPullState(pull: PullAt): { words: string; symbol: Symbol; tone: Tone; who: Who } {
  const facts = pull.facts;
  const ready = readinessOf(facts);
  const base = facts?.baseRef ?? "main";
  // Waiting in the merge queue is not work happening on it, so it does not spin (#6950).
  if (ready.state === "queued") return { words: `#${pull.number} in the merge queue`, symbol: "wt", tone: "plain", who: null };
  if (facts && conflictsOf(facts)) return { words: `#${pull.number} conflicts with ${base}`, symbol: "bad", tone: "bad", who: "agent" };
  if (facts?.checks && facts.checks.failed > 0) return { words: `#${pull.number} ${checksWords(pull)}`, symbol: "bad", tone: "bad", who: "agent" };
  if (facts?.review === "changes_requested") return { words: `#${pull.number}: changes asked for`, symbol: "bad", tone: "bad", who: "agent" };
  if (pull.state === "draft") return { words: `Draft pull request #${pull.number}, ${checksWords(pull)}`, symbol: "dr", tone: "plain", who: "agent" };
  if (ready.state === "ready") return { words: `Waiting on the owner's merge of #${pull.number}`, symbol: "wt", tone: "plain", who: "owner" };
  // Only checks that are running spin (#6950): facts not read yet, or no checks started, are said as what they are.
  if (!facts || !facts.checks) return { words: `Pull request #${pull.number} open, not read yet`, symbol: "idle", tone: "plain", who: null };
  if (facts.checks.running > 0) return { words: `Pull request #${pull.number} open, checks running`, symbol: "run", tone: "plain", who: null };
  if (facts.checks.total === 0) return { words: `Pull request #${pull.number} open, checks not started`, symbol: "wt", tone: "plain", who: null };
  return { words: `Pull request #${pull.number} open: ${(ready.reasons[0] ?? "not ready").replace(/^./, (letter) => letter.toLowerCase())}`, symbol: "wt", tone: "plain", who: null };
}

// ── Plan ─────────────────────────────────────────────────────────────────────

/** A plan waits for a yes, was built (a person said yes and a build began), or was replaced by a newer plan. */
export const PLAN_STATES = ["waiting", "built", "replaced"] as const;
export type PlanState = (typeof PLAN_STATES)[number];

export const PLAN_WORD: Record<PlanState, string> = { waiting: "Waiting for a yes", built: "Built", replaced: "Replaced" };

/** A stored plan's state; anything the console does not know reads as replaced, which asks nothing of anyone. */
export const planStateOf = (stored: string): PlanState => ((PLAN_STATES as readonly string[]).includes(stored) ? (stored as PlanState) : "replaced");


/**
 * Where a plan that has not been built stands (#7187). A stored plan stays
 * `waiting` from the moment it is posted until its build really starts, so
 * that word alone cannot tell a plan nobody has answered from one whose build
 * is in the start queue, or one answered with something that builds nothing.
 * plan-standing.ts reads the columns and says what each kind means.
 */
export type PlanStanding =
  | { kind: "waits" }
  | { kind: "queued"; row: number; /** Null while the build waits after an issue still open (#7353). */ place: number | null }
  | { kind: "held"; row: number }
  | { kind: "starting"; row: number }
  | { kind: "no_build" };

/** What `standingOf` reads: the plan's build row in the start queue and its newest card (plan-standing.ts `STANDING_COLUMNS`). */
export interface StandingRecord {
  line_row: string | number | null;
  line_state: string | null;
  line_place: string | number | null;
  card_state: string | null;
  card_no_build: boolean | null;
}

/** Where a waiting plan stands, from the columns above. */
export function standingOf(record: StandingRecord): PlanStanding {
  const row = Number(record.line_row);
  if (record.line_state === "waiting") return { kind: "queued", row, place: record.line_place === null ? null : Math.max(1, Number(record.line_place)) };
  if (record.line_state === "starting") return { kind: "starting", row };
  if (record.line_state === "held") return { kind: "held", row };
  // A row waiting for a yes beside a card answered with no build is a build given back since (starts.ts `giveBack`): it needs a yes again.
  if (record.card_state === "answered" && record.card_no_build === true && record.line_state !== "needs_yes") return { kind: "no_build" };
  return { kind: "waits" };
}

export const WAITS: PlanStanding = { kind: "waits" };

/** True when the plan waits on a person: nobody has said yes, or the yes has to be given again. */
export const waitsForYes = (standing: PlanStanding | null | undefined) => (standing ?? WAITS).kind === "waits";

/** The standing as a status symbol and a short label, the same on every page. */
export function standingWords(plan: number, standing: PlanStanding | null | undefined): { words: string; symbol: "wt" | "hand" | "run" | "off" } {
  const at = standing ?? WAITS;
  if (at.kind === "queued") return { words: at.place === null ? "Build queued, waiting on another issue first" : `Build queued, place ${at.place}`, symbol: "wt" };
  if (at.kind === "held") return { words: "Build held in the queue", symbol: "hand" };
  if (at.kind === "starting") return { words: "Build starting", symbol: "run" };
  if (at.kind === "no_build") return { words: "Closed, no build", symbol: "off" };
  return { words: `Plan ${plan} waits for a yes`, symbol: "wt" };
}

/**
 * A plan's journey (#7178, src/journeys.ts): one record per plan from its
 * post to its merge, or to why it stopped. While it goes on it is at a
 * stage, the furthest it stands at now; once it stops it also has an end.
 */
export const JOURNEY_STAGES = ["waiting_for_yes", "in_line", "building", "pull_open", "merged"] as const;
export type JourneyStage = (typeof JOURNEY_STAGES)[number];

export const JOURNEY_STAGE_WORD: Record<JourneyStage, string> = {
  waiting_for_yes: PLAN_WORD.waiting,
  in_line: "Build in line",
  building: "Building",
  pull_open: "Pull request open",
  merged: "Merged",
};

/**
 * Why a journey stopped short of a merge. `held`: its build is held in the
 * start queue. `refused`: its card was answered with something that builds
 * nothing, or its build row left the line before it started.
 * `never_picked_up`: its build was given back because no session took it,
 * and none began since. `ended_without_pull`: a build began, or a pull
 * request was opened, and none is open or merged now. `replaced`: a newer
 * plan was posted on its issue.
 */
export const JOURNEY_ENDS = ["held", "refused", "never_picked_up", "ended_without_pull", "replaced"] as const;
export type JourneyEnd = (typeof JOURNEY_ENDS)[number];

export const JOURNEY_END_WORD: Record<JourneyEnd, string> = {
  held: "Held",
  refused: "Refused",
  never_picked_up: "Not picked up",
  ended_without_pull: "Ended without a pull request",
  replaced: "Superseded by a re-plan",
};

/** A journey's one word: its end when it has one, else its stage. */
export const journeyWord = (journey: { stage: JourneyStage; end: JourneyEnd | null }) => (journey.end ? JOURNEY_END_WORD[journey.end] : JOURNEY_STAGE_WORD[journey.stage]);

// ── Fixes and Stuck ──────────────────────────────────────────────────────────

/** The jobs a fix start does on a pull request (#7052), as the start queue stores them. */
const FIX_JOBS = ["fix_conflicts", "fix_ci", "fix_both"] as const;
export type FixJob = (typeof FIX_JOBS)[number];

export const isFixJob = (value: unknown): value is FixJob => typeof value === "string" && (FIX_JOBS as readonly string[]).includes(value);

/** The button's words. */
export const FIX_LABEL: Record<FixJob, string> = { fix_conflicts: "Fix conflicts", fix_ci: "Fix checks", fix_both: "Fix conflicts and checks" };
/** What the row says while the started agent is at it. */
export const FIXING_WORD: Record<FixJob, string> = { fix_conflicts: "Fixing conflicts", fix_ci: "Fixing checks", fix_both: "Fixing conflicts and checks" };
/** "fixing conflicts": the words in the middle of a sentence (the notice line, a refusal, an issue's strip). */
export const fixingPhrase = (job: FixJob) => FIXING_WORD[job].replace(/^F/, "f");

/** A pull request as the fix rule reads it. */
export interface FixPull {
  number: number;
  state: PullState;
  facts: PullFacts | null;
}

/**
 * The job an open pull request needs, or null: a conflict with its base (with
 * failed checks too, both, conflicts first), or failed checks when they are
 * the only thing that stops it. A draft, one in the merge queue, and one
 * whose facts were never read need none.
 */
export function jobOf(pull: FixPull): FixJob | null {
  const facts = pull.facts;
  if (pull.state !== "open" || !facts || facts.inQueue) return null;
  const conflicts = conflictsOf(facts);
  const red = (facts.checks?.failed ?? 0) > 0;
  if (conflicts) return red ? "fix_both" : "fix_conflicts";
  // "Only blockers are failed checks": changes asked for is a person's call, not a mechanical fix.
  if (red && facts.review !== "changes_requested") return "fix_ci";
  return null;
}

/** What unsticks a stuck thing: every stuck row carries one. */
export const STUCK_FIXES = ["fix_conflicts", "fix_checks", "restart", "give_back"] as const;
export type StuckFix = (typeof STUCK_FIXES)[number];

export const FIX_WORD: Record<StuckFix, string> = { fix_conflicts: "Fix conflicts", fix_checks: "Fix checks", restart: "Restart", give_back: "Give back" };

/** The fix a job is: a conflict, with or without failed checks, is fixed first. */
const fixOfJob = (job: FixJob): StuckFix => (job === "fix_ci" ? "fix_checks" : "fix_conflicts");

/** The two times of the stuck rule and when it arrived (settings.ts reads them). */
export interface FlagTimes {
  /** An agent with no activity for this long is stuck. */
  flagHours: number;
  /** And a claim held this long is released back to the backlog. */
  releaseHours: number;
  /** When the rule arrived: a claim already past the flag time before it is flagged only, for its first week. */
  ruleSince: Date;
}

/** How long after the rule arrives a claim that was already past the flag time is flagged only. */
export const GRACE_DAYS = 7;

/** What the rule reads of an agent's hold on its work: a claimed issue (stalls.ts), or one session. */
export interface AgentHold {
  /** An agent is on it, or a `claimed:` label holds it. */
  claimed: boolean;
  /** An incident, parked, or done by hand: never stuck. */
  excluded: boolean;
  /** What it waits on, in a few words (a person, or its account's usage coming back); null when it waits on nothing. */
  waitsOn: string | null;
  lastActivityAt: Date;
}

/** A stuck thing: since when, where that is known, and what unsticks it. */
export interface Stuck {
  since: Date | null;
  fix: StuckFix;
}

/**
 * Stuck, the one rule, two cases and no third:
 *
 * - **An agent with no activity for the flag time** (`agent`). Not while it
 *   waits on a person, and not while its account is out of usage: both are
 *   said in `waitsOn` by whoever read the hold. Its fix is the job its open
 *   pull request needs when it needs one (`pull`: a conflict or failed
 *   checks is fixed, not started over), else a restart when an agent can be
 *   started on the work now, else giving it back to the board.
 * - **An open pull request with a conflict or failed checks and nobody on
 *   it** (`pull`). `nobody` is the reader's answer (fixes.ts: no live session
 *   on it, its issue or its branch, and no fix start on its way). Its fix is
 *   the job it needs.
 *
 * Null when the thing is not stuck.
 */
export function stuckOf(
  thing: { agent: AgentHold; flagHours: number; startable: boolean; pull?: FixPull | null } | { pull: FixPull; nobody: boolean },
  now: Date,
): Stuck | null {
  if (!("agent" in thing)) {
    const job = jobOf(thing.pull);
    return job && thing.nobody ? { since: null, fix: fixOfJob(job) } : null;
  }
  const { agent } = thing;
  if (!agent.claimed || agent.excluded || agent.waitsOn !== null) return null;
  const since = new Date(agent.lastActivityAt.getTime() + thing.flagHours * HOUR);
  if (now.getTime() < since.getTime()) return null;
  const job = thing.pull ? jobOf(thing.pull) : null;
  return { since, fix: job ? fixOfJob(job) : thing.startable ? "restart" : "give_back" };
}

/**
 * When a claim with no activity since `lastActivityAt` is due for release:
 * the release time after its last activity, or, for one already stuck when
 * the rule arrived, not before the rule's first `GRACE_DAYS` are over. The
 * one place this is worked out, so a page saying when and the pass doing it
 * agree.
 */
export function releaseAtOf(lastActivityAt: Date, times: FlagTimes): Date {
  const last = lastActivityAt.getTime();
  // Already stuck when the rule arrived: only flagged, for the rule's first week.
  const graceOver = last + times.flagHours * HOUR <= times.ruleSince.getTime() ? times.ruleSince.getTime() + GRACE_DAYS * 24 * HOUR : 0;
  return new Date(Math.max(last + times.releaseHours * HOUR, graceOver));
}

export type StallVerdict = { kind: "none" } | { kind: "flag" | "release"; since: Date };

/**
 * What the hourly pass does with one claim: nothing, flag it as stuck since
 * when, or release it. Stuck is `stuckOf`; release is due at `releaseAtOf`.
 */
export function stallVerdict(hold: AgentHold, times: FlagTimes, now: Date): StallVerdict {
  const since = stuckOf({ agent: hold, flagHours: times.flagHours, startable: true }, now)?.since;
  if (!since) return { kind: "none" };
  return { kind: now.getTime() >= releaseAtOf(hold.lastActivityAt, times).getTime() ? "release" : "flag", since };
}

// ── Start ────────────────────────────────────────────────────────────────────

/** Where a start (one agent session the console launched, or one that called it) stands, in the Agents page's order after the two that have no session yet. */
export const START_STATES = ["in_queue", "on_its_way", "waiting_on_you", "working", "stuck", "finished"] as const;
export type StartState = (typeof START_STATES)[number];

export const START_WORD: Record<StartState, string> = {
  in_queue: "In the queue",
  on_its_way: "On its way",
  waiting_on_you: "Waiting on you",
  working: "Working",
  stuck: "Stuck",
  finished: "Finished",
};

/** The states a session can be in: a start has the first two only before its session calls. */
export const SESSION_STATES = ["waiting_on_you", "working", "stuck", "finished"] as const satisfies readonly StartState[];
export type SessionState = (typeof SESSION_STATES)[number];

/** How a finished build ended: with a pull request, or without one and why. */
type BuildEnd = { kind: "pull_request"; number: number } | { kind: "ended_without_pull"; reason: string };

export interface StateSentence {
  words: string;
  symbol: Symbol;
  tone: Tone;
  who: Who;
  finished: boolean;
  /** The one state of the session. */
  now: SessionState;
  /** What unsticks it, when it is stuck; null otherwise. */
  fix: StuckFix | null;
  /** For a finished build: how it ended. Null for anything else. */
  end: BuildEnd | null;
  /**
   * True while the agent is at work right now: it says it is starting or working, its last call is under
   * `LIVE_MINUTES` old, and its work is not over. Whatever the sentence says (an open pull request's checks
   * included), this is what the start guard and an issue's Now line test (issue-now.ts).
   */
  live: boolean;
  /** When `live` lapses if it makes no other call, so an open page can draw itself again then (script.ts). Null when not live. */
  until: Date | null;
}

/** What the sentence is made from. */
export interface StateFacts {
  /** The agent's own check-in word, or null when it never checked in. */
  state: string | null;
  /** The one line it gave with its check-in. */
  note: string | null;
  lastSeenAt: Date;
  /** Where the issue it is on stands, as the copy holds it; null when the copy has no such issue. */
  issueState: WorkState | PullState | null;
  /** The pull request for its work (agent-talk.ts `pullOf`). */
  pull: PullAt | null;
  /** A plan on its issue that has not been built, and where it stands (`PlanStanding`); left out, it waits for a yes. */
  planWaiting: { id: number; standing?: PlanStanding } | null;
  /** The newest plan this session posted, whatever became of it. */
  ownPlan: { id: number; state: PlanState } | null;
  /** What the console started it for, when it was started from the console. */
  kind: string | null;
  /** The flag time as set (settings.ts); `DEFAULT_FLAG_HOURS` when left out. */
  flagHours?: number;
  /** False when no agent can be started on its issue now (starts.ts `notStartable`), so a stuck one is given back, not restarted. */
  startable?: boolean;
}

const isOpenPull = (pull: PullAt | null) => pull?.state === "open" || pull?.state === "draft";
const firstLine = (text: string) => text.split("\n")[0]?.trim() ?? "";

/** "no call for 40 minutes", "no call for 3 hours": how long a session that says it is working has been silent. */
/** "45 minutes", "3 hours": how long since `since`, in whole minutes under two hours and whole hours past that. */
function lengthSince(since: Date, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - since.getTime()) / 60_000));
  if (minutes < 120) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  return `${Math.floor(minutes / 60)} hours`;
}

const silentFor = (lastSeenAt: Date, now: Date) => `no call for ${lengthSince(lastSeenAt, now)}`;

/**
 * Whether nothing more is expected of the agent: its pull request merged or
 * closed, its issue closed, it checked in as done, it was a plan session
 * whose plan was built or replaced, or it has made no call for the flag time
 * with no open pull request, or its plan was answered with something that
 * builds nothing. A row that waits on a person (a plan waiting
 * for a yes, a green pull request waiting on the merge, a blocked agent, one
 * that says it is done with no pull request found) never counts as
 * finished, however long since its last call.
 */
export function isFinished(facts: StateFacts, now: Date): boolean {
  return stateSentence(facts, now).finished;
}

/**
 * The one sentence for an agent's state (#6875), and with it the session's
 * one state. The agent's own check-in word says what it last told the
 * console, which is often no longer true: its pull request may have merged
 * since, or never been opened. So the sentence is drawn from what the copy of
 * GitHub holds about the pull request for its work, and says who acts next.
 */
export function stateSentence(facts: StateFacts, now: Date): StateSentence {
  const said = sentenceOf(facts, now);
  // Waiting on a person is never stuck, and neither is work that is over, nor a build that waits in the start queue.
  const waits = said.who === "person" || said.who === "owner";
  const stuck = said.finished
    ? null
    : stuckOf(
        { agent: { claimed: true, excluded: false, waitsOn: waits ? "a person" : (said.waitsOn ?? null), lastActivityAt: facts.lastSeenAt }, flagHours: facts.flagHours ?? DEFAULT_FLAG_HOURS, startable: facts.startable !== false, pull: facts.pull },
        now,
      );
  const live = !said.finished && (facts.state === "working" || facts.state === "starting") && isLive(facts.lastSeenAt, now);
  return {
    words: said.words,
    symbol: said.symbol,
    tone: said.tone,
    who: said.who,
    finished: said.finished,
    now: said.finished ? "finished" : waits ? "waiting_on_you" : stuck ? "stuck" : "working",
    fix: stuck?.fix ?? null,
    end: said.finished && facts.kind === "build" ? (facts.pull ? { kind: "pull_request", number: facts.pull.number } : { kind: "ended_without_pull", reason: said.words }) : null,
    live,
    until: live ? new Date(facts.lastSeenAt.getTime() + LIVE_MINUTES * 60_000) : null,
  };
}

/** `waitsOn`: what it waits on that is neither a person nor this session (a free slot in the start queue), so it is never stuck. */
type Said = Pick<StateSentence, "words" | "symbol" | "tone" | "who" | "finished"> & { waitsOn?: string };
const sentence = (words: string, symbol: Symbol, tone: Tone, who: Who, finished: boolean): Said => ({ words, symbol, tone, who, finished });

function sentenceOf(facts: StateFacts, now: Date): Said {
  const { pull } = facts;
  if (pull?.state === "merged") return sentence(`#${pull.number} merged`, "mg", "good", null, true);
  if (pull?.state === "closed") return sentence(`#${pull.number} closed without merging`, "off", "plain", null, true);
  if (facts.issueState === "done" || facts.issueState === "dropped") return sentence(facts.issueState === "done" ? "Issue closed as done" : "Issue closed, not planned", "off", "plain", null, true);
  if (facts.state === "blocked") {
    const note = facts.note ? firstLine(facts.note) : "";
    return sentence(note ? `Blocked: ${note}` : "Blocked", "wt", "warn", "person", false);
  }
  const answered = facts.planWaiting && !waitsForYes(facts.planWaiting.standing) ? facts.planWaiting : null;
  if (facts.planWaiting && !answered) return sentence(standingWords(facts.planWaiting.id, facts.planWaiting.standing).words, "wt", "plain", "person", false);
  if (pull && isOpenPull(pull)) {
    const open = openPullState(pull);
    return sentence(open.words, open.symbol, open.tone, open.who, false);
  }
  // Answered (#7187), and said only after an open pull request, which is what is happening now. A plan answered with no
  // build stays `waiting` for good and is tied to every session of its account on the issue, so a session at work there
  // keeps its own sentence below; any other is finished. A build in the start queue waits on a free slot, not on a person
  // and not on this session, so its row is under Working however long since the session's last call.
  const atWork = facts.state === "working" || facts.state === "starting";
  if (answered && answered.standing?.kind !== "no_build") {
    const said = standingWords(answered.id, answered.standing);
    return { ...sentence(said.words, said.symbol, "plain", null, false), waitsOn: "a free slot" };
  }
  if (answered && !atWork && facts.state !== "done") {
    const said = standingWords(answered.id, answered.standing);
    return sentence(said.words, said.symbol, "plain", null, true);
  }
  if (facts.state === "done") return sentence("Done", "ok", "good", null, true);
  // A plan session is finished once its plan was built or replaced: the build is its own session.
  if (facts.ownPlan && facts.ownPlan.state !== "waiting") return sentence(`Plan ${facts.ownPlan.id} ${facts.ownPlan.state === "built" ? "built" : "replaced"}`, "ok", "good", null, true);
  // Its account ran out of usage, with no plan waiting, no pull request open and no plan of its own built or replaced: nothing more comes of this session, and a person picks the work up in another account or after the reset.
  if (facts.state === "limit_hit") return sentence("Stopped at its account's usage limit", "wt", "warn", "person", false);
  // It says it is done and nothing shows it: a person has to look, however long since its last call.
  if (facts.state === "waiting_for_review") return sentence("Says it is done; no pull request found", "wt", "warn", "person", false);
  // From here no pull request of its work is open and nothing waits on a person, so a session past the flag time is finished.
  if (pastFlagTime(facts.lastSeenAt, now, facts.flagHours)) return sentence(facts.state ? "Stopped calling" : "Has not checked in", "idle", "plain", null, true);
  if (facts.state === "working" || facts.state === "starting") {
    const words = facts.state === "starting" ? "Starting" : facts.kind === "plan" ? "Writing the plan" : facts.kind === "build" ? "Building" : facts.kind === "answer" ? "Answering" : facts.kind === "investigate" ? "Investigating" : "Working";
    // It spins only while it is calling (#6950). Past that, and before the flag time, the words say how long it has been silent.
    if (isLive(facts.lastSeenAt, now)) return sentence(words, "run", "plain", "agent", false);
    return sentence(`${words}, ${silentFor(facts.lastSeenAt, now)}`, "wt", "plain", "agent", false);
  }
  return sentence("Has not checked in", "idle", "plain", null, false);
}

/**
 * A start's one state. Before a session answers for it, it is in the queue
 * (waiting for a slot) or on its way (sent, for at most `LIVE_MINUTES`); once
 * a session does, it is that session's state. One that was sent and never
 * answered is finished: nothing more comes of it.
 */
export function startNow(start: { inQueue: boolean; sentAt: Date | null; session: Pick<StateSentence, "now"> | null }, now: Date): StartState {
  if (start.session) return start.session.now;
  if (start.inQueue) return "in_queue";
  return start.sentAt && isLive(start.sentAt, now) ? "on_its_way" : "finished";
}

// ── Queue ────────────────────────────────────────────────────────────────────

/**
 * What a slot's tile on the Work page says of the start holding it (#7353).
 * It reads the start's tie to its session (queue.ts `runningStarts`, #7196),
 * never whether the Agents page happens to list that session.
 */
export const QUEUE_TILES = ["starting", "working", "waiting_for_review", "paused", "not_picked_up", "no_activity", "did_not_check_in"] as const;
export type QueueTile = (typeof QUEUE_TILES)[number];

/** A tile's lead word. "Working" and "No activity" add a time, "Paused" when it carries on. */
export const QUEUE_TILE_WORD: Record<QueueTile, string> = {
  starting: "Starting",
  working: "Working",
  // A build that checked in waiting for review watches its pull request's checks, and keeps its slot while it does (#7292).
  waiting_for_review: "Watching its pull request",
  paused: "Paused by usage limit",
  not_picked_up: "Not picked up",
  no_activity: "No activity",
  did_not_check_in: "Did not check in",
};

/** The tiles that are stuck: they say why in one line, and offer Release. A tile that is working never does. */
export const STUCK_TILES: readonly QueueTile[] = ["not_picked_up", "no_activity", "did_not_check_in"];

/** What a stuck tile offers. Nudge is step 2 of #7353. */
export type TileAction = "release";

/** What `queueTileOf` reads of a start that holds a slot. */
export interface TileFacts {
  /** When Anthropic was asked to start it. */
  sentAt: Date;
  /** The session it is tied to (#7196); null while none has reached the console. */
  session: { lastSeenAt: Date; state: string | null } | null;
  /** While this is ahead, its account is at its usage limit. */
  limitUntil: Date | null;
  /** Why its account would not pick it up, as the account's own flag says it ("Burner has not picked up a start since …"); null when it shows no reason. */
  accountWhy: string | null;
  /** The Settings flag time, in hours (settings.ts `stall_flag_hours`). */
  flagHours: number;
}

export interface TileSaid {
  tile: QueueTile;
  /** The tile's words: its lead word and, for some, a time. */
  words: string;
  symbol: Symbol;
  /** One line saying why it is stuck or paused; null for a tile doing what it should. */
  reason: string | null;
  actions: readonly TileAction[];
}

/**
 * The one rule for a running start's tile (#7353), in this order. With a tied
 * session: a build that checked in waiting for review is that; one whose
 * account is at its limit is paused; one silent past the flag time has had no
 * activity; else it is working, with when it last called. With none: under
 * `LIVE_MINUTES` it is starting; past that it was not picked up when its
 * account says why, and "Did not check in" only when no session was ever
 * tied and the account shows no reason. `clock` writes a time as the pages do.
 */
export function queueTileOf(facts: TileFacts, now: Date, clock: (at: Date) => string): TileSaid {
  const said = (tile: QueueTile, words: string, symbol: Symbol, reason: string | null): TileSaid => ({ tile, words, symbol, reason, actions: STUCK_TILES.includes(tile) ? ["release"] : [] });
  const session = facts.session;
  if (session) {
    if (session.state === "waiting_for_review") return said("waiting_for_review", QUEUE_TILE_WORD.waiting_for_review, "wt", null);
    if (facts.limitUntil && facts.limitUntil.getTime() > now.getTime())
      return said("paused", `${QUEUE_TILE_WORD.paused}, carries on at ${clock(facts.limitUntil)}`, "wt", "Its account is at its usage limit. The session carries on by itself once the limit lifts.");
    if (pastFlagTime(session.lastSeenAt, now, facts.flagHours))
      return said("no_activity", `${QUEUE_TILE_WORD.no_activity} for ${lengthSince(session.lastSeenAt, now)}`, "bad", `Its session last called at ${clock(session.lastSeenAt)}${session.state ? ` and last checked in ${session.state.replace(/_/g, " ")}` : ""}.`);
    return said("working", `${QUEUE_TILE_WORD.working} · last call ${clock(session.lastSeenAt)}`, "run", null);
  }
  if (isLive(facts.sentAt, now)) return said("starting", QUEUE_TILE_WORD.starting, "run", null);
  if (facts.accountWhy) return said("not_picked_up", QUEUE_TILE_WORD.not_picked_up, "bad", facts.accountWhy);
  return said("did_not_check_in", QUEUE_TILE_WORD.did_not_check_in, "bad", `Sent at ${clock(facts.sentAt)}. No session of it has reached the console.`);
}

/** What `queueRowOf` reads of a row of the line. */
export interface RowFacts {
  /** A row in line is one of the first four; the rest have left it. */
  state: "needs_yes" | "waiting" | "held" | "starting" | "started" | "refused" | "removed";
  /** Its place among the rows that wait only for a slot, 1 first; null for any other. */
  place: number | null;
  /** The issue it waits after, or null. */
  after: number | null;
  /** True once `after` happened: the issue closed, or a pull request that closes it merged. */
  afterMet: boolean;
  /** The open pull request that closes `after`, when there is one. */
  afterPull: number | null;
  /** Why it still waits, when the runner said (an account full, say). */
  reason: string | null;
  /** The open issues that block its issue (`blockedBy`): a plan or a build waits for them to close (#7181). */
  blockedBy?: readonly number[];
  /** What it starts. A fix (`chore`) never waits for a slot (#7417), so it never says it does. */
  kind?: string;
  /** While no account has room for it to finish (pacing.ts): what Start now asks first. */
  roomConfirm?: string | null;
}

/**
 * The one rule for what a row of the line says (#7353): the Work page and an
 * issue's page. A row whose `after` has not happened says what it waits on;
 * "Waiting for a free slot" is only for a row a slot is all it lacks.
 */
export function queueRowWords(row: Pick<RowFacts, "state" | "place" | "after" | "afterMet" | "afterPull" | "blockedBy" | "kind" | "roomConfirm">): string {
  const waitsOn =
    row.after !== null && !row.afterMet
      ? row.afterPull !== null
        ? `Waiting on #${row.after} to merge (PR #${row.afterPull})`
        : `Waiting on #${row.after} to close`
      : row.blockedBy?.length
        ? `Waits for ${blockersWords(row.blockedBy)}`
        : null;
  // A build that needs a yes, or a held row, says so first, and then what it will still wait on once it is let go.
  if (row.state === "needs_yes" || row.state === "held") return `${row.state === "held" ? "Held" : "Needs your yes"}${waitsOn ? ` · then ${waitsOn.charAt(0).toLowerCase()}${waitsOn.slice(1)}` : ""}`;
  if (row.state === "starting") return "Starting now";
  if (waitsOn) return waitsOn;
  // No account has room for it to finish (pacing.ts): the reason after it says when one is likely to.
  if (row.roomConfirm) return "Waiting";
  // A fix starts past At a time (#7417): only an account with room holds it back, and the reason after it says which.
  // A Stitch review (#7758) goes past At a time too.
  if (row.kind === "chore" || row.kind === "review") return "Waiting for an account with room.";
  return row.place !== null ? `Waiting for a free slot, number ${row.place} in line.` : "Waiting for a free slot.";
}

/**
 * The question "Start now" asks first when a row's `after` has not happened (#7353): "#7177 waits for #7175 (PR #7256),
 * which hasn't merged. Start anyway?", or when no account has room for it to finish (pacing.ts). Null when nothing is
 * waited on, so the press starts it at once.
 */
export function startNowConfirm(row: Pick<RowFacts, "after" | "afterMet" | "afterPull" | "roomConfirm"> & { issue: number | null }): string | null {
  // Waiting for an account with room to finish (pacing.ts): the pacing page's "Start Build #7400 now? Burner's window may fill…".
  if (row.after === null || row.afterMet) return row.roomConfirm ?? null;
  const who = row.issue === null ? "This row" : `#${row.issue}`;
  return row.afterPull !== null ? `${who} waits for #${row.after} (PR #${row.afterPull}), which hasn't merged. Start anyway?` : `${who} waits for #${row.after}, which is still open. Start anyway?`;
}

/** A row's whole line of words: what it waits on, and why the runner kept it waiting. */
export const queueRowLine = (row: RowFacts) => `${queueRowWords(row)}${row.state === "waiting" && row.reason ? ` · ${row.reason}` : ""}`;

// ── Press ────────────────────────────────────────────────────────────────────

/**
 * What came of a press (#7182, Paul 2026-12-07: "I can't ACTUALLY tell what's happening"): a Fix conflicts or Fix
 * checks on a pull request, and a Build, Plan or Investigate on an issue. Once pressed, the button becomes this status
 * and stays until the work ends, and a second press is handed the same status (queue.ts `add`), never a second agent.
 */
export const PRESS_STATES = ["in_line", "starting", "working", "not_picked_up", "pushed", "ended"] as const;
export type PressState = (typeof PRESS_STATES)[number];

/** A press status's lead word. A fix that ends with nothing pushed says `PRESS_ENDED_FIX_WORD` instead of "Ended without a pull request". */
export const PRESS_WORD: Record<PressState, string> = {
  in_line: "In line",
  starting: "Starting",
  working: "Working",
  not_picked_up: "Not picked up",
  pushed: "Pushed",
  ended: "Ended without a pull request",
};
/** A fix works on a pull request that is already open, so one that pushed nothing ends without a push. */
export const PRESS_ENDED_FIX_WORD = "Ended without a push";

/** What `pressNow` reads, as presses.ts loads it for many targets at once. */
export interface PressFacts {
  /** The row of the line still open for it (`RowFacts`' first four states), or null. */
  row: (Pick<RowFacts, "state" | "place" | "after" | "afterMet" | "afterPull" | "reason" | "kind" | "roomConfirm"> & { id: number; requeuedFrom: number | null }) | null;
  /** The newest start made for it, or null. */
  start: {
    id: number;
    /** queue.ts `QueueKind`: "chore" is a fix. */
    kind: string;
    account: string;
    sentAt: Date;
    /** A person, or the queue putting it back in line, released it (queue.ts `release`). */
    released: boolean;
    /** It holds a slot now (queue.ts `runningStarts`). */
    holdsSlot: boolean;
    /** queue.ts' row it was started from, for the link; null for one made before the queue. */
    row: number | null;
    /** Why its account would not pick it up now (starts.ts `accountWhy`); null when it shows no reason. */
    accountWhy: string | null;
    /** Its account is out of usage or not picking up starts (`requeues`): the queue puts the start back in line by itself. */
    goesBack: boolean;
    /** While this is ahead, its account is at its usage limit. */
    limitUntil: Date | null;
    /** Its newest session (session-ties.ts `SESSION_OF`), or null while none has reached the console. */
    session: { id: string; startedAt: Date; lastSeenAt: Date; state: string | null; note: string | null } | null;
    /** For a build: a pull request came of it (its session's branch, or one that closes its issue opened after it). */
    pull: boolean;
  } | null;
  /** For a fix: when the console's copy first held its pull request's current head (github-pulls.ts); null when unknown. */
  headSeenAt: Date | null;
}

export interface PressNow {
  state: PressState;
  /** The one line the status chip says, built from the Work page's own words where it can. */
  words: string;
  symbol: Symbol;
  /** Where opening the chip goes: its row on Work, or the agent's page. */
  href: string | null;
  /** True while a row or a start for it is still open: a second press is handed this, and the button stays hidden. */
  open: boolean;
  /** For a fix that pushed: when the copy first saw its push. A pull request read as needing a fix after this makes the press history (#7420). */
  pushedAt?: Date;
}

/** Sessions that have stopped, as queue.ts `STOPPED` reads them: a build waiting for review still watches its checks. */
const pressStopped = (kind: string, state: string | null) => state === "done" || state === "blocked" || (kind !== "build" && state === "waiting_for_review");

/**
 * The one rule for a press's status (#7182), in this order. A row still in line is In line (its place and why it waits,
 * as the Work page says it), or "back in line" when the queue put it back for a start that was not picked up. Else the
 * newest start: a fix whose pull request has a head the copy first saw after the start was Pushed; a session that hit its
 * usage limit was Not picked up; one that stopped Ended without a pull request (a fix: without a push), unless a build's
 * pull request or a plan came of it, which needs no status; one still at it is Working. With no session: Starting for
 * `LIVE_MINUTES`, then Not picked up, saying it goes back in line only when its account says why (queue.ts puts exactly
 * those back). A released start nobody put back, and one with no activity for the flag time that holds no slot, is
 * nothing to show: the button is back. `clock` writes a time as the pages do.
 */
export function pressNow(facts: PressFacts, now: Date, clock: (at: Date) => string): PressNow | null {
  const row = facts.row;
  const start = facts.start;
  if (row) {
    const href = `/work#row-${row.id}`;
    // The runner is starting it this moment, and has not chosen its account yet.
    if (row.state === "starting") return { state: "starting", words: queueRowWords(row), symbol: "run", href, open: true };
    if (row.requeuedFrom !== null && start && start.id === row.requeuedFrom) {
      const place = row.place !== null ? `, number ${row.place}` : "";
      return { state: "in_line", words: `${PRESS_WORD.not_picked_up} in ${start.account}, back in line${place}.${row.reason ? ` ${row.reason}` : ""}`, symbol: "wt", href, open: true };
    }
    return { state: "in_line", words: `${PRESS_WORD.in_line}: ${queueRowLine(row)}`, symbol: "wt", href, open: true };
  }
  if (!start) return null;
  const session = start.session;
  const last = session?.lastSeenAt ?? start.sentAt;
  if (!start.holdsSlot && pastFlagTime(last, now)) return null;
  const queueHref = start.row !== null ? `/work#row-${start.row}` : "/work";
  if (session) {
    const href = `/agents/${session.id}`;
    // A head the copy first saw after the fix's own session began: a push from before the press, read late, is not its push.
    if (start.kind === "chore" && facts.headSeenAt && facts.headSeenAt.getTime() > session.startedAt.getTime())
      return { state: "pushed", words: `${PRESS_WORD.pushed} at ${clock(facts.headSeenAt)}`, symbol: "ok", href, open: start.holdsSlot, pushedAt: facts.headSeenAt };
    if (session.state === "limit_hit") {
      const until = start.limitUntil && start.limitUntil.getTime() > now.getTime() ? `, out of usage until ${clock(start.limitUntil)}` : "";
      return { state: "not_picked_up", words: `${PRESS_WORD.not_picked_up}: ${start.account} stopped at its usage limit${until}.`, symbol: "bad", href, open: false };
    }
    if (pressStopped(start.kind, session.state)) {
      if (start.kind !== "chore" && (start.kind !== "build" || start.pull)) return null;
      const lead = start.kind === "chore" ? PRESS_ENDED_FIX_WORD : PRESS_WORD.ended;
      const why = session.note ? firstLine(session.note) : session.state === "blocked" ? "it checked in blocked" : "it gave no reason";
      return { state: "ended", words: `${lead}: ${why}`, symbol: "off", href, open: false };
    }
    // Its account at its usage limit, the session carries on once it lifts: what the Work page's Running row says (`queueTileOf`).
    if (start.limitUntil && start.limitUntil.getTime() > now.getTime())
      return { state: "working", words: `${QUEUE_TILE_WORD.paused}, carries on at ${clock(start.limitUntil)}`, symbol: "wt", href, open: start.holdsSlot };
    return { state: "working", words: `${PRESS_WORD.working}, checked in ${clock(session.lastSeenAt)}`, symbol: "run", href, open: start.holdsSlot };
  }
  if (start.released) return null;
  if (isLive(start.sentAt, now)) return { state: "starting", words: `${PRESS_WORD.starting} in ${start.account}`, symbol: "run", href: queueHref, open: true };
  if (start.accountWhy) return { state: "not_picked_up", words: `${PRESS_WORD.not_picked_up}. ${start.accountWhy}${start.goesBack ? " It goes back in line." : ""}`, symbol: "bad", href: queueHref, open: start.holdsSlot };
  return { state: "not_picked_up", words: `${PRESS_WORD.not_picked_up}: sent to ${start.account} at ${clock(start.sentAt)}, and no session of it has reached the console.`, symbol: "bad", href: queueHref, open: start.holdsSlot };
}

// ── Account ──────────────────────────────────────────────────────────────────

/**
 * The version of the saved prompt every account's task stores (starts.ts
 * `TASK_PROMPT` writes it into the text). A session passes it on get_start.
 * Raised only when the saved prompt's own lines change.
 */
export const PROMPT_VERSION = 1;

/** What the rules read of a Claude account (starts.ts `Account` has them all). */
export interface AccountFacts {
  /** It has a start address stored. */
  ready: boolean;
  /** One of its open connections can still call the console without signing in again. */
  signedIn: boolean;
  /** Why its newest start failed, when only storing the address or its token again puts it right; else null. */
  refusedFor: string | null;
  /** When the oldest start it has not picked up was made; null while it picks them up. */
  silentSince: Date | null;
  /** The newest prompt version a start of it reported; null until one has. */
  promptVersion: number | null;
  /** While this is ahead, the account is at its usage limit (usage.ts). */
  limitUntil: Date | null;
  /** While this is ahead, the account's own usage meter, read lately, says it is near full (meter.ts); null or absent when it has room or no recent reading. */
  meterFullUntil?: Date | null;
}

/** Every way an account can need its person (#6879), in the order setting one up meets them. */
export type AccountFlagKind = "no_address" | "signed_out" | "start_refused" | "silent" | "prompt";

/** True once a start made since the address was stored reported this version of the saved prompt or a higher one (#6986). */
export const promptIsCurrent = (account: Pick<AccountFacts, "promptVersion">, version: number = PROMPT_VERSION) => account.promptVersion !== null && account.promptVersion >= version;

/**
 * The one rule for whether an account needs its person (#6879), read by the
 * Health › Agents, Starting agents and `waiting_on`, so they cannot disagree. Null for a
 * healthy account. When several apply, the earliest step of setting one up
 * wins, since fixing it may clear the ones after: no start address, then its
 * connection signed out, then a start refused until the address or token is
 * stored again, then not picking up starts, then an older saved prompt.
 * starts.ts `accountNeeds` adds the sentence and where it is put right.
 */
export function accountFlag(account: Omit<AccountFacts, "limitUntil">): AccountFlagKind | null {
  if (!account.ready) return "no_address";
  if (!account.signedIn) return "signed_out";
  if (account.refusedFor) return "start_refused";
  if (notPickingUp(account)) return "silent";
  if (!promptIsCurrent(account)) return "prompt";
  return null;
}

/** Out of usage: someone has said the account is at its usage limit and when that lifts, and it has not yet (usage.ts). A limit with no reset time holds nothing. */
export const outOfUsage = (account: Pick<AccountFacts, "limitUntil">, now: Date) => account.limitUntil !== null && account.limitUntil.getTime() > now.getTime();

/** Near full: the account's own usage meter, read lately, says its 5-hour or weekly window is nearly used up, and that has not reset (#7467, meter.ts). */
export const meterFull = (account: Pick<AccountFacts, "meterFullUntil">, now: Date) => account.meterFullUntil != null && account.meterFullUntil.getTime() > now.getTime();

/** No new agent goes to the account: someone said it is at its limit, or its own meter says it is near full. */
export const startsHeld = (account: Pick<AccountFacts, "limitUntil" | "meterFullUntil">, now: Date) => outOfUsage(account, now) || meterFull(account, now);

/** Not picking up: a start made in the account has gone untaken, with nothing from it checking in since (#7087; starts.ts reads `silentSince`). */
export const notPickingUp = (account: Pick<AccountFacts, "silentSince">) => account.silentSince !== null;

export const ACCOUNT_STATES = ["ready", "out_of_usage", "not_picking_up", "needs_setup"] as const;

export const ACCOUNT_WORD: Record<(typeof ACCOUNT_STATES)[number], string> = { ready: "Ready", out_of_usage: "Out of usage", not_picking_up: "Not picking up", needs_setup: "Needs setup" };

export type AccountState =
  | { state: "ready" }
  /** Someone said it is at its usage limit and when that lifts, or its own meter says it is near full; `meter` when the meter's time is the later. */
  | { state: "out_of_usage"; until: Date; meter: boolean }
  /** A start made in it has gone untaken, with nothing from it checking in since (#7087). */
  | { state: "not_picking_up"; since: Date }
  /** Its person has a step of setting it up to do: which one. */
  | { state: "needs_setup"; step: Exclude<AccountFlagKind, "silent"> };

/**
 * An account's one state. Out of usage first when someone said so, and not
 * picking up second: no agent is started in either, whatever else is true of
 * it, and both pass by themselves or with one look at its task. Then what its
 * person has to set up, then out of usage by its own meter (#7467), whose
 * hold can last days and so never hides a step its person can take now.
 */
export function accountState(account: AccountFacts, now: Date): AccountState {
  const said = outOfUsage(account, now) ? account.limitUntil : null;
  const metered = meterFull(account, now) ? (account.meterFullUntil ?? null) : null;
  // A limit said lasts hours; the meter's hold can last the rest of the week, so it never hides a step its person can take now.
  if (said) return { state: "out_of_usage", until: metered && metered.getTime() > said.getTime() ? metered : said, meter: metered !== null && metered.getTime() > said.getTime() };
  if (notPickingUp(account) && account.silentSince) return { state: "not_picking_up", since: account.silentSince };
  const flag = accountFlag(account);
  if (flag && flag !== "silent") return { state: "needs_setup", step: flag };
  return metered ? { state: "out_of_usage", until: metered, meter: true } : { state: "ready" };
}

/**
 * True when a start this account did not pick up goes back in line by itself (#7182, queue.ts `requeueUntaken`): it is out
 * of usage or not picking up starts, both of which pass by themselves. An account its person has to set up does not: its
 * start keeps its stuck tile and Release.
 */
export const requeues = (account: AccountFacts, now: Date, sentAt: Date) => {
  // Only what was said counts here, never the meter: an account near full still runs what it took, and a start of it
  // that is only slow would be put back and run twice.
  const state = accountState({ ...account, meterFullUntil: null }, now).state;
  // Not picking up is worked out from untaken starts (starts.ts `SILENT_SINCE`), this one included: it counts only when the
  // account was already silent before this start was sent, else a session that is only slow would be put back and run twice.
  return state === "out_of_usage" || (state === "not_picking_up" && account.silentSince !== null && account.silentSince.getTime() < sentAt.getTime());
};

/** True when an agent can be started in the account now: it has an address, is not out of usage or near full by its meter, and picks its starts up. */
export const canBeStarted = (account: Pick<AccountFacts, "ready" | "limitUntil" | "meterFullUntil" | "silentSince">, now: Date) => account.ready && !startsHeld(account, now) && !notPickingUp(account);

// ── Cards ────────────────────────────────────────────────────────────────────

/** Where a press on a card's option leads, said under it by the console, not by whoever wrote the option. */
export const OPTION_LEADS_WORD = {
  build: "Lines up its build on Work",
  /** A building option on a plan whose yes is also a go for its steps' plans (goes.ts, #7017). */
  go: "Builds it, and lets its steps' plans build on this go",
  none: "Starts nothing",
} as const;

// ── Speed (#7464) ────────────────────────────────────────────────────────────

/** The two numbers every speed bar shows: the middle wait, and the wait the slowest one in twenty gets or worse. */
export const SPEED_WORD = { median: "Median", slowest: "Slowest 5%" } as const;

/**
 * What a member waits for, by where Sentry keeps it (`members-web` / `members-mobile`) and its op: the words Health ›
 * Speed puts on each bar. speed.ts `MEMBER_PROJECTS` says which are read; an op added there needs its words here.
 */
export const MEMBER_WAIT_WORD: Readonly<Record<string, string>> = {
  "members-web/pageload": "Web page load",
  "members-web/navigation": "Web screen change",
  "members-mobile/ui.load": "Phone app open",
  "members-mobile/navigation": "Phone screen change",
};

/** What each of Speed's words times, said once under the chart that uses it. */
export const SPEED_MEANS = {
  members:
    "Page load: from opening the web app until the page is drawn. Screen change: from a tap to the next screen drawn. App open: from opening the phone app until its first screen is drawn. Timed in members' own browsers and phones (Sentry).",
  median: "Median: half the waits were shorter.",
  slowest: "Slowest 5%: one wait in twenty was this long or longer.",
  firstByte: "Server first byte: how long the web server took to start answering. A member's page still has to load after it.",
  serverTime: "Server time: how long the API took to answer a request. A member's screen still has to draw after it.",
  recorded:
    "Counted inside the API for every request it answered, not a sample, and sent here each minute. Only routes, counts, times and the calling app and version are sent: never a member, an address or what was asked.",
  split:
    "Checks: sign-in and permission checks. Database: time with a database, sign-in or file storage call in flight. Our code: the rest of the request's own time. Waiting: on top of that, how long the API was busy with other work while this request was in it. Each bar is the average request plus its wait, so the parts add up to the bar.",
  routeTable:
    "Share: of all the time the API spent answering. Checks kept: permission and membership checks answered from what the request had already read. Hidden tabs: calls from a browser tab nobody was looking at.",
  callers: "Web versions are the build's commit; the phone's is the app's version. A version whose calls mostly come from hidden tabs is flagged: a tab is asking while nobody uses it.",
  load:
    "From Google Cloud's own figures for the API's Cloud Run service, read every 10 minutes. CPU: the slowest 5% of the API's instances, how much of their CPU was in use (100% is all of it). Slowest 5%: as Cloud Run times a request at its front door, cold starts included. Members active: people who used the app in that hour (PostHog), a count only.",
  verdict:
    "A slow hour is one whose slowest 5% is at least twice the quiet hours' (the hours with no more requests than the middle hour). CPU near 100% is 85% or more.",
  database:
    "Database time: how long the database spent running each statement, read hourly. Statements are as Postgres keeps them, with every value taken out. Realtime polling: the database's time spent answering Supabase Realtime's checks for new rows.",
} as const;
