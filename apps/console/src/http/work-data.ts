/**
 * The Work page as the React page reads it (#7420, web/routes.ts `WorkData`): the start queue and the pull requests in
 * one list, one row per piece of work. An issue's plan, its row in line, its running start and the pull request that
 * closes it are one row; a pull request that closes no issue with a row of its own, and a start that names no issue, are
 * rows alone. Every word a row shows is said here, so the page types none.
 *
 * Since the Inbox folded into Work (#7600), Needs you also holds what waits on the reader that is no piece of work: an
 * agent's question, an agent waiting on them, and a missing thing that stopped an agent (one row however many accounts
 * hit it); Done today also lists the cards answered today. Everything stuck lives here too (#7646): a stuck thing that is
 * already a row is marked Stuck on that row, and a stuck claim with no row of its own is a row with its one fix
 * (`stuckRowsOf`). Issues in triage and the ones done by hand are not here: one press cannot settle them, so they are
 * listed on the Roadmap's To triage. The sidebar counts these rows by the same rules (`waitsOf`, `stuckRowsOf`,
 * sidebar.ts), so the badge and the section agree.
 *
 * Pure: the server reads what it joins (start-http.ts `workRead`), so a spec can hand it any state.
 */

import { workTitle, type WorkingAgent } from "../agent-talk.js";
import { isWorkPlan, recommendedBuild, type Card } from "../cards.js";
import type { GoStart } from "../goes.js";
import { FIX_LABEL, PULL_NOW_WORD, START_WORD, checksWords, conflictsOf, pullNow, queueRowLine, startNowConfirm, type PressNow, type PullNow, type TileSaid } from "../facts.js";
import { fixPlace, gapGroups, mayGrant, servedBy, servedWords, type GapGroup } from "../gaps.js";
import type { Waiting } from "../home.js";
import { fixWords, type FixView } from "../fixes.js";
import { githubUrl } from "../github.js";
import { quietFor, releaseWords } from "../issue-now.js";
import { kindTitle, rowAsker, type QueueRow, type RunningStart } from "../queue.js";
import type { OutOfUsage, StuckItem } from "../stalls.js";
import { hrefOf, type PullFacts, type PullRow } from "../work.js";
import {
  agentHref,
  TRACK_STOPS,
  WORK_SECTIONS,
  type StopState,
  type TrackStop,
  type WorkButton,
  type WorkChip,
  type WorkData,
  type WorkMenu,
  type WorkRow,
  type WorkRun,
  type WorkSection,
  type WorkSymbol,
  type PressChip,
} from "../../web/routes.js";
import { answerLine, cardView, resumeLine, saidOf } from "./card-data.js";
import { agoInline } from "./pages.js";
import { count, ordinal } from "./text.js";
import type { Placed } from "../starts.js";
import { STITCH_LOGIN, STOP_WORD, stitchRows, type StitchInput } from "../stitch.js";

export const REVIEW_WORD: Record<NonNullable<PullFacts["review"]>, string> = { approved: "Approved", changes_requested: "Changes asked for", none: "None yet" };

/** A press's status (facts.ts `PressNow`) as the chip draws it. */
export const chipOf = (said: PressNow): PressChip => ({ words: said.words, symbol: said.symbol, href: said.href, open: said.open });

/** A start that holds a slot, with what its tile says (facts.ts `queueTileOf`). */
export interface WorkStart {
  start: RunningStart;
  said: Pick<TileSaid, "words" | "symbol" | "reason" | "actions">;
}

/** A pull request merged today: what Done today lists. */
export interface MergedPull {
  number: number;
  title: string;
  closes: readonly number[];
  mergedAt: Date;
  askedBy: string;
}

export interface WorkInput {
  now: Date;
  owner: boolean;
  reader: number;
  atATime: number;
  running: readonly WorkStart[];
  line: readonly QueueRow[];
  /** The open cards this reader may answer: a plan's card is its issue's row's, any other a row of its own (#7600). */
  cards: readonly Card[];
  /** What else waits on the reader alone (home.ts `waitingOn`, read with the open cards' issues left out, so a thing waits once). */
  waiting: Pick<Waiting, "agents" | "gaps" | "stoppedGaps">;
  /**
   * What is stuck that this reader is shown (stalls.ts `stuckNow`, #7646): every stuck pull request, and the stuck claims,
   * all of them for the owner and the ones that wait on anyone else (`stallWaitsOn`).
   */
  stuck: readonly StuckItem[];
  /** The claims that wait only on their account's usage coming back (stalls.ts `outOfUsageNow`): quiet rows of Running. Left out, none. */
  paused?: readonly OutOfUsage[];
  /** The builds Move to another account may move (queue.ts `movableStarts`, #7732). Left out, none. */
  movable?: readonly RunningStart[];
  /** The cards answered since the day began, newest first: Done today lists them. */
  answered: readonly Card[];
  /** The open pull requests, drafts among them. */
  pulls: readonly PullRow[];
  /** What each open pull request's Fix draws (fixes.ts `fixViews`, with its press). */
  fixes: ReadonlyMap<number, NonNullable<FixView>>;
  merged: readonly MergedPull[];
  /** The titles of issues a row waits on that are not rows themselves, for their chips. */
  titles: ReadonlyMap<number, string>;
  /** When GitHub was last copied; null when it never was. */
  readAt: Date | null;
  /** The steps started, or waiting in line, on an epic's go (goes.ts `goStarts`). Left out, none. */
  goes?: readonly GoStart[];
  /** The Stitch pull requests' lanes and reviews (stitch.ts `stitchInput`, #7758). Left out, a Stitch pull request still has its row there, its files not read. */
  stitch?: StitchInput;
}

/** What Start all says before the press when a yes it gives is an epic's go (#7017): "Also gives #10 a go for its steps' plans". */
export const goNote = (issues: readonly number[]): string | null =>
  issues.length ? `Also gives ${issues.map((one) => `#${one}`).join(", ")} ${issues.length === 1 ? "a go" : "goes"} for ${issues.length === 1 ? "its" : "their"} steps' plans` : null;

/** "Start 3 builds": Start all's button (#7017). */
export const startAllLabel = (count: number) => `Start ${count} ${count === 1 ? "build" : "builds"}`;

/** What the sections are called, and what an empty one says. */
export const WORK_SECTION_WORD: Record<WorkSection, { title: string; empty: string }> = {
  needs_you: { title: "Needs you", empty: "Nothing needs you." },
  running: { title: "Running", empty: "Nothing is running." },
  up_next: { title: "Up next", empty: "Nothing is in line." },
  stitch: { title: "Stitch", empty: "No pull request from Stitch is open." },
  done: { title: "Done today", empty: "Nothing merged or answered today." },
};

/** The word each symbol is said with, where the row's own state does not say more. */
export const WORK_SYMBOL_WORD: Record<WorkSymbol, string> = {
  plan: "Plan",
  pr_open: "Pull request open",
  pr_draft: "Draft",
  pr_bad: "Needs a fix",
  pr_queue: "Merge queue",
  pr_merged: "Merged",
  agent: "Agent working",
};


/** One piece of work, as its sources are gathered before it becomes a row. */
export interface Piece {
  key: string;
  number: number | null;
  isPull: boolean;
  title: string | null;
  rows: QueueRow[];
  starts: WorkStart[];
  card: Card | null;
  pull: PullRow | null;
  merged: MergedPull | null;
  /** What is stuck on it (#7646): a stuck claim on its issue or its pull request, or its pull request stuck alone. */
  stuck: StuckItem | null;
}

const issueKey = (number: number) => `issue-${number}`;
const pullKey = (number: number) => `pull-${number}`;

const piece = (key: string, number: number | null, isPull: boolean): Piece => ({ key, number, isPull, title: null, rows: [], starts: [], card: null, pull: null, merged: null, stuck: null });

/** The pull request's state now (facts.ts `pullNow`): what its symbol, track and button are drawn from, never from a press. */
const stateOf = (pull: PullRow): { state: PullNow; reasons: string[] } => pullNow(pull);

/** The left symbol: a clock while an agent works on it, else the pull request's state, else a plan. */
function symbolOf(one: Piece): WorkSymbol {
  if (one.merged) return "pr_merged";
  if (one.starts.some((start) => start.start.session !== null)) return "agent";
  if (!one.pull) return "plan";
  const state = stateOf(one.pull).state;
  if (state === "draft") return "pr_draft";
  if (state === "needs_fix") return "pr_bad";
  if (state === "merge_queue") return "pr_queue";
  return "pr_open";
}

/** Whether a fix is under way, or a fix press is still open: the Checks stop is then the one it is on, not broken. */
const fixing = (fix: NonNullable<FixView> | null) => fix?.kind === "fixing" || (fix?.kind === "pressed" && fix.press.open);

/**
 * The six stops. A pull request puts every stop before it behind it; without one, the furthest start or row on the issue
 * says where it is. A yes owed by this reader, and a pull request ready for them to merge, are theirs.
 */
export function trackOf(one: Piece, fix: NonNullable<FixView> | null, mayAnswer: boolean): Record<TrackStop, StopState> {
  const all = (state: StopState): Record<TrackStop, StopState> => ({ Plan: state, Yes: state, Build: state, PR: state, Checks: state, Merged: state });
  if (one.merged) return all("done");
  const track = all("ahead");
  const kinds = (kind: string) => one.rows.some((row) => row.kind === kind) || one.starts.some((start) => start.start.kind === kind);
  if (one.pull) {
    Object.assign(track, { Plan: "done", Yes: "done", Build: "done" });
    const now = stateOf(one.pull).state;
    if (now === "draft") return { ...track, PR: "now" };
    track.PR = "done";
    const checks = one.pull.facts?.checks;
    const red = one.pull.facts !== null && (conflictsOf(one.pull.facts) || (checks?.failed ?? 0) > 0);
    if (red || now === "needs_fix") track.Checks = fixing(fix) ? "now" : "broken";
    else if (now === "ready_to_merge" || now === "merge_queue") track.Checks = "done";
    else track.Checks = "now";
    if (now === "ready_to_merge") track.Merged = "yours";
    else if (now === "merge_queue") track.Merged = "now";
    return track;
  }
  if (kinds("build")) {
    const waitsForYes = one.rows.some((row) => row.kind === "build" && row.state === "needs_yes") && !one.starts.some((start) => start.start.kind === "build");
    if (waitsForYes) return { ...track, Plan: "done", Yes: mayAnswer ? "yours" : "now" };
    return { ...track, Plan: "done", Yes: "done", Build: "now" };
  }
  if (one.card) return { ...track, Plan: "done", Yes: mayAnswer ? "yours" : "now" };
  return { ...track, Plan: "now" };
}

const trackWords = (track: Record<TrackStop, StopState>) => TRACK_STOPS.map((stop) => `${stop} ${STOP_WORD[track[stop]]}`).join(", ");

/** The start on a row this reader may release: a stuck one they asked for, or any stuck one for the owner. Release sends this one. */
const releasableOf = (one: Piece, input: Pick<WorkInput, "owner" | "reader">) =>
  one.starts.find((start) => start.said.actions.includes("release") && (input.owner || start.start.byGithubId === input.reader));

/**
 * The build on an issue this reader may move to another account (#7732): one paused at its account's limit, or stopped
 * there by its own check-in (queue.ts `movableStarts`), theirs or any for the owner.
 */
const movableOn = (number: number | null, input: Pick<WorkInput, "owner" | "reader" | "movable">) =>
  number === null ? undefined : (input.movable ?? []).find((start) => start.issue === number && (input.owner || start.byGithubId === input.reader));
const movableOf = (one: Piece, input: Pick<WorkInput, "owner" | "reader" | "movable">) => (one.isPull ? undefined : movableOn(one.number, input));
/** What the Move dialog names as the account a build is paused in. */
const moveFrom = (start: RunningStart | undefined) => (start ? { account: start.account, person: start.accountLogin ?? null } : null);

/** What a waiting row offers this reader, from the first row of it in line, and Release or Move to another account from its running start. */
function menuOf(one: Piece, input: Pick<WorkInput, "owner" | "reader" | "movable">): WorkMenu {
  const row = one.rows[0];
  const releasable = releasableOf(one, input);
  const movable = movableOf(one, input);
  const startNow = row !== undefined && input.owner && row.state === "waiting";
  return {
    move: row !== undefined && input.owner && row.state !== "starting",
    startNow,
    confirm: startNow && row ? startNowConfirm(row) : null,
    remove: row !== undefined && (input.owner || row.byGithubId === input.reader) && row.state !== "starting",
    release: releasable !== undefined,
    moveAccount: moveFrom(movable),
  };
}

/** The one button: a plan's card to review, a yes to give again, a fix nobody is on, or a merge. */
function buttonOf(one: Piece, fix: NonNullable<FixView> | null, mayAnswer: boolean): WorkButton {
  if (one.card && mayAnswer) {
    // A plan whose build never checked in waits for the same yes again (#7087): one press gives it, as the line's "Build it" did.
    const row = one.rows.find((each) => each.kind === "build" && each.state === "needs_yes");
    if (one.card.returned && row) return { kind: "build", row: row.id };
    return { kind: "review", card: cardView(one.card) };
  }
  if (!one.pull || one.merged) return null;
  if (fix?.kind === "fix") return { kind: "fix", pull: one.pull.number, press: { label: FIX_LABEL[fix.job], job: fix.job } };
  // The fix a press started has ended and the pull request needs it again: the button is back beside its chip.
  if (fix?.kind === "pressed" && fix.again && fix.job) return { kind: "fix", pull: one.pull.number, press: { label: FIX_LABEL[fix.job], job: fix.job } };
  if (stateOf(one.pull).state === "ready_to_merge") return { kind: "merge", href: githubUrl(one.pull.number, true) };
  return null;
}

/** What the row says it is, in a few words: its pull request's state and first reason, its agent, or where it is in line. */
function wordOf(one: Piece, fix: NonNullable<FixView> | null, symbol: WorkSymbol): string {
  if (one.merged) return PULL_NOW_WORD.merged;
  const start = one.starts[0];
  if (start && symbol === "agent") return start.said.words;
  // A row in line says why it waits there, even when a pull request is open on its issue.
  const waiting = one.rows[0];
  if (waiting && !start) return queueRowLine(waiting);
  if (one.pull) {
    const said = fixWords(fix);
    if (said) return said;
    const { state, reasons } = stateOf(one.pull);
    return reasons[0] ? `${PULL_NOW_WORD[state]}: ${reasons[0]}` : PULL_NOW_WORD[state];
  }
  if (start) return start.said.words;
  const row = one.rows[0];
  if (row) return queueRowLine(row);
  if (one.card) return "Plan waiting for a yes";
  return WORK_SYMBOL_WORD[symbol];
}

/** One quiet line under the title: what it is, whose account, why it is where it is, who asked. */
function detailOf(one: Piece, now: Date): string {
  const parts: string[] = [];
  const start = one.starts[0];
  const row = one.rows[0];
  if (start) parts.push(kindTitle(start.start.kind), start.start.account, ...(start.said.reason ? [start.said.reason] : []));
  else if (row) parts.push(kindTitle(row.kind), row.account ?? "Console chooses", queueRowLine(row), `Asked by ${rowAsker(row)}`);
  if (one.pull) {
    const review = one.pull.facts?.review;
    parts.push(
      `PR #${one.pull.number}`,
      checksWords(one.pull),
      ...(review && review !== "none" ? [REVIEW_WORD[review]] : []),
      ...(one.pull.facts ? [`+${count(one.pull.facts.additions)} −${count(one.pull.facts.deletions)}`] : []),
      ...(row || start ? [] : [`Asked by ${one.pull.askedBy}`]),
    );
  }
  if (one.merged) parts.push(`PR #${one.merged.number}`, `Merged ${agoInline(one.merged.mergedAt, now)}`, `Asked by ${one.merged.askedBy}`);
  if (!parts.length && one.card) parts.push(`Plan by ${one.card.byLabel}`, `Asked ${agoInline(one.card.askedAt, now)}`);
  return parts.join(" · ");
}

/** What a piece waits on, first to last: its row's `after`, the pull request it is stacked on, then its open blockers. */
function waitsOfPiece(one: Piece, stackedOn: ReadonlyMap<number, string>, keyOfIssue: (issue: number) => string): { key: string; number: number }[] {
  const waits: { key: string; number: number }[] = [];
  const add = (key: string, number: number) => {
    if (key !== one.key && !waits.some((wait) => wait.key === key)) waits.push({ key, number });
  };
  for (const row of one.rows) if (row.after !== null && !row.afterMet) add(keyOfIssue(row.after), row.after);
  const base = one.pull ? stackedOn.get(one.pull.number) : undefined;
  // The key names the number its row shows: the issue the lower pull request closes, or that pull request alone.
  if (base) add(base, Number(base.slice(base.indexOf("-") + 1)));
  for (const row of one.rows) for (const blocker of row.blockedBy) add(keyOfIssue(blocker), blocker);
  return waits;
}

/** The page of the agent at work on a row: its first start with a session. */
const agentOf = (one: Piece): string | null => {
  const session = one.starts.find((each) => each.start.session !== null)?.start.session;
  return session ? `/agents/${session.id}` : null;
};

/** How long a start has run: "8 min", "1 h 10 min". */
export function ranWords(from: Date, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - from.getTime()) / 60_000));
  if (minutes < 1) return "just now";
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}

/** What a start that is not a build is doing, in a word. */
const DOING: Partial<Record<RunningStart["kind"], string>> = { plan: "Planning", investigate: "Investigating", answer: "Answering", chore: "Fixing", resume: "Picking up", job: "Running its job", review: "Reviewing" };

/**
 * What a row of Running draws (#7467; the top bar and running rows page, picked as drawn 2026-12-10): its moving mark, its
 * state in a word, its plan step, where it runs and for how long, its checks, and when a start its account's limit paused
 * carries on. A pull request no agent is on still shows its checks. Null for a row with neither.
 */
export function runOf(one: Piece, now: Date): WorkRun | null {
  const start = one.starts[0]?.start;
  const read = one.pull?.facts?.checks ?? null;
  const checks = read && read.total > 0 ? { passed: read.passed, total: read.total, running: read.running, failed: read.failed } : null;
  const checking = checks !== null && checks.running > 0;
  if (!start) {
    if (!one.pull || one.merged) return null;
    return { mark: checking ? "checks" : "still", word: checking ? "Checks running" : checks && checks.failed > 0 ? "Checks failed" : "Open", step: null, where: null, continuesAt: null, checks };
  }
  const where = `${start.account} · ${ranWords(start.startedAt, now)}`;
  const step = start.session?.step ?? null;
  // A stuck start (no activity, not picked up, did not check in) says so in its own words, the ones Release is offered for.
  const said = one.starts[0]?.said;
  if (said?.actions.includes("release")) return { mark: "stuck", word: said.words, step, where: said.reason ? `${said.reason} · ${where}` : where, continuesAt: null, checks };
  const builds = start.kind === "build" || start.kind === "resume" || start.kind === "chore";
  // A build whose pull request is up waits for review while it watches the checks: that is what it is doing now, even
  // once its account reaches its limit (queueTileOf reads them in this order too).
  if (start.session && builds && start.session.state === "waiting_for_review")
    return { mark: "checks", word: checking ? "Checks running" : checks && checks.failed > 0 ? "Checks failed" : "Watching its pull request", step, where, continuesAt: null, checks };
  const paused = start.limitUntil !== null && start.limitUntil.getTime() > now.getTime();
  if (paused && start.limitUntil) return { mark: "paused", word: `Paused at ${start.account}'s limit`, step, where, continuesAt: start.limitUntil.toISOString(), checks };
  if (!start.session) return { mark: "starting", word: "Starting", step: null, where, continuesAt: null, checks };
  if (!builds) return { mark: "plan", word: DOING[start.kind] ?? "Planning", step, where, continuesAt: null, checks };
  return { mark: "build", word: start.kind === "build" ? "Building" : (DOING[start.kind] ?? "Building"), step, where, continuesAt: null, checks };
}

/** A row's go (#7017): only on a step that started, or waits in line, on an epic's go and has not merged. */
function goOf(one: Piece, input: Pick<WorkInput, "goes" | "owner" | "reader">): WorkRow["go"] {
  if (one.number === null || one.isPull || one.merged) return null;
  const found = input.goes?.find((each) => each.issue === one.number);
  if (!found) return null;
  // No Hold once its pull request is open, by the one rule `holdGo` refuses by (goes.ts `HAS_PULL`).
  return { words: `Started on ${found.byLogin}'s go of #${found.epic}`, card: found.card, hold: !found.hasPull && one.pull === null && (input.owner || input.reader === found.byGithubId) };
}

/** Rows in their order, each child under the row it hangs from, depth first. */
function hung(rows: readonly WorkRow[]): WorkRow[] {
  const keys = new Set(rows.map((row) => row.key));
  const children = new Map<string, WorkRow[]>();
  for (const row of rows) if (row.parent && keys.has(row.parent)) children.set(row.parent, [...(children.get(row.parent) ?? []), row]);
  const out: WorkRow[] = [];
  const seen = new Set<string>();
  const visit = (row: WorkRow) => {
    if (seen.has(row.key)) return;
    seen.add(row.key);
    out.push(row);
    for (const child of children.get(row.key) ?? []) visit(child);
  };
  for (const row of rows) if (!row.parent || !keys.has(row.parent)) visit(row);
  // A loop of waits has no root: its rows still show, in their own order.
  for (const row of rows) visit(row);
  return out;
}

/** Up next in its own order: a parent kept only when it is the row above, or the row above hangs under it too. */
function inLine(rows: readonly WorkRow[], parentChip: ReadonlyMap<string, WorkChip>): WorkRow[] {
  return rows.map((row, index) => {
    const above = rows[index - 1];
    const chip = parentChip.get(row.key);
    if (!row.parent || !chip || (above && (above.key === row.parent || above.parent === row.parent))) return row;
    return { ...row, parent: null, chips: [chip, ...row.chips] };
  });
}

/**
 * Needs you's order (Paul, 2026-12-11, #7646: "prioritize fixes and merging PRs. Those should live higher than reviews"):
 * Fix, Merge, Restart and Give back on what is stuck, Grant, Answer, then Review and Build, then anything else (an agent
 * waiting, opened on its own page). A row marked Stuck keeps its own button's rank.
 */
const BUTTON_ORDER: Record<NonNullable<WorkButton>["kind"], number> = { fix: 0, merge: 1, restart: 2, give_back: 2, grant: 3, answer: 4, review: 5, build: 6, open: 7, stitch_review: 8, stitch_issue: 8 };
const rankOf = (row: WorkRow) => (row.button ? BUTTON_ORDER[row.button.kind] : 8);

/** What waits on the reader that is no piece of work (#7600), as Needs you draws it and the sidebar counts it. */
export interface Waits {
  /** Open cards that are not a plan reviewed on its issue's row: an agent's question, an incident's finding. */
  asks: readonly Card[];
  agents: readonly WorkingAgent[];
  /** Missing things that stopped an agent, one per thing however many accounts hit it. */
  gaps: readonly GapGroup[];
}

/** The kinds of `waitingOn` Needs you reads at length, the sidebar too, so the two count the same rows. */
export const WAITS_READ = ["agents", "gaps", "stuck"] as const;

/** "Shawn", or "3 accounts hit it". */
const accountsWords = (group: GapGroup) => (group.accounts.length === 1 ? (group.accounts[0] as string) : `${count(group.accounts.length)} accounts hit it`);

/**
 * One missing thing as Work's and Health › Access's rows both say it (#7600): its title, its line (who hit it, its kind,
 * what for, how many reports and when), where it is put right, its issue, and the gaps Granted marks for this reader.
 */
export function gapRowWords(group: GapGroup, reader: { githubId: number; owner: boolean }, now: Date) {
  const newest = group.gaps[0] as GapGroup["gaps"][number];
  const served = servedBy(newest.what);
  return {
    title: `Cannot reach ${group.what}`,
    detail: [
      accountsWords(group),
      group.kind,
      `Needed for: ${newest.neededFor}`,
      group.reports > 1 ? `${count(group.reports)} reports, the newest ${agoInline(group.lastAt, now)}` : agoInline(group.lastAt, now),
    ].join(" · "),
    // A thing the console's read tools serve says so first (#7762): an agent reads it there while it waits.
    place: served ? `${servedWords(served)} ${fixPlace(group.kind)}` : fixPlace(group.kind),
    number: newest.issue,
    href: newest.issue !== null ? hrefOf({ isPull: false, number: newest.issue }) : null,
    grant: group.gaps.filter((one) => mayGrant(one, reader)).map((one) => one.id),
  };
}

/**
 * The one rule Needs you and the sidebar's number both follow, so the badge is the section's count. An agent waiting on
 * an issue whose claim is stuck (`stuck`, the claims' issues) is not a row of its own: the stuck row is that thing's one home (#7646).
 */
export function waitsOf(cards: readonly Card[], waiting: Pick<Waiting, "agents" | "gaps" | "stoppedGaps">, stuck: ReadonlySet<number> = new Set()): Waits {
  return {
    asks: cards.filter((card) => card.state === "open" && !isWorkPlan(card)),
    agents: waiting.agents.rows.filter((agent) => agent.workingOn === null || !stuck.has(agent.workingOn)),
    // A thing any account's agent was stopped by is here for each person with a report of it, the rest Access's (gaps.ts `stoppedKeys`).
    gaps: gapGroups(waiting.gaps.rows).filter((group) => waiting.stoppedGaps.has(group.key)),
  };
}

export const waitsCount = (waits: Waits): number => waits.asks.length + waits.agents.length + waits.gaps.length;

/** The issues of the stuck claims among `stuck`: an agent's row on one is left out (`waitsOf`). */
export const stuckClaimsOf = (stuck: readonly StuckItem[]): Set<number> => new Set(stuck.flatMap((item) => (item.kind === "claim" ? [item.number] : [])));

/** What is already a row of Needs you, as the sidebar knows it without drawing Work: the plans' issues, and the pull requests it counts with the issues they close. */
export interface CountedRows {
  plans: ReadonlySet<number>;
  pulls: readonly { number: number; closes: readonly number[] }[];
}

/**
 * How many rows the stuck claims add to Needs you (#7646), for the sidebar's count: a claim adds one unless its issue is
 * already a plan's row there, or a pull request it is the fix of (its flagged one, or one closing its issue) is already
 * counted. A stuck claim on any other row brings that row into Needs you with its fix, and one with no row at all is a
 * row of its own, so either adds one. A stuck pull request with nobody on it is already counted as one that needs a Fix.
 */
export function stuckRowsOf(claims: readonly { number: number; pull: number | null }[], counted: CountedRows): number {
  return claims.filter((claim) => !counted.plans.has(claim.number) && !counted.pulls.some((pull) => pull.number === claim.pull || pull.closes.includes(claim.number))).length;
}

/** The red mark a stuck thing is drawn with, on its own row or the row it is part of. */
const STUCK_MARK = { symbol: "bad", word: START_WORD.stuck } as const;

/**
 * What unsticks a stuck claim that has no other button: a fresh plan (Restart) when the stuck rule says so and no pull
 * request of its own is open, since a fresh plan beside open work would compete with it; otherwise Give back, so whoever
 * picks it up carries on from where it was left.
 */
const stuckButton = (claim: Extract<StuckItem, { kind: "claim" }>): WorkButton =>
  claim.fix === "restart" && claim.fixPull === null ? { kind: "restart", issue: claim.number } : { kind: "give_back", issue: claim.number };

/** A stuck thing's word (#7646): "Stuck · No activity for 5 hours", or a stuck pull request's own reason. */
const stuckWord = (item: StuckItem, now: Date) => `${START_WORD.stuck} · ${item.kind === "claim" ? `No activity for ${quietFor(item.lastActivityAt, now)}` : item.why}`;

/** The words a session last checked in with, for a stuck claim whose agent left no note. */
const STATE_SAID: Record<string, string> = {
  starting: "Last said it was starting",
  working: "Last said it was working",
  blocked: "Last said it was blocked",
  waiting_for_review: "Last said it was waiting for review",
  done: "Last said it was done",
  limit_hit: "Last said its account reached a usage limit",
};

/** What a stuck claim's agent last said: its note quoted, else the word it last checked in with. */
const saidWords = (item: StuckItem): string[] => {
  if (item.kind !== "claim") return [];
  if (item.said) return [`“${item.said}”`];
  const state = STATE_SAID[item.state ?? ""];
  return state ? [state] : [];
};

/** A stuck claim with no row on Work (#7646): its issue, who held it, how long it has been quiet, and its one fix. */
function stallRow(claim: Extract<StuckItem, { kind: "claim" }>, now: Date): WorkRow {
  return waitRow(`stall-${claim.number}`, {
    number: claim.number,
    title: claim.title ?? `Issue #${claim.number}`,
    href: hrefOf({ isPull: false, number: claim.number }),
    mark: STUCK_MARK,
    // Where its work was left (its pull request, else its branch), so whoever presses knows what to pick up from.
    detail: [
      `#${claim.number}`,
      ...(claim.lastBy ? [claim.lastBy] : []),
      `No activity for ${quietFor(claim.lastActivityAt, now)}`,
      ...(claim.pull !== null ? [`Pull request #${claim.pull}`] : claim.branch ? [`Branch ${claim.branch}`] : []),
      ...saidWords(claim),
      releaseWords(claim, now),
    ].join(" · "),
    button: stuckButton(claim),
  });
}

/** A claim that waits only on its account's usage (#7646): a quiet row of Running that says when it carries on, with nothing to press. */
function pausedRow(one: OutOfUsage, movable?: RunningStart): WorkRow {
  const row = waitRow(`paused-${one.number}`, {
    number: one.number,
    title: one.title,
    href: hrefOf({ isPull: false, number: one.number }),
    mark: { symbol: "idle", word: `Paused at ${one.account}'s limit` },
    detail: [`#${one.number}`, one.account, ...(one.pull !== null ? [`Pull request #${one.pull}`] : [])].join(" · "),
    button: null,
  });
  // Its build can go on in another account now (#7732): the one thing this row offers.
  const moving = movable ? { start: movable.start, menu: { ...row.menu, moveAccount: moveFrom(movable) } } : {};
  return { ...row, ...moving, run: { mark: "paused", word: `Paused at ${one.account}'s limit`, step: null, where: one.account, continuesAt: one.until.toISOString(), checks: null } };
}

/** A row that is no piece of work: drawn with a status mark and no track, nothing in its menu. */
function waitRow(key: string, parts: Pick<WorkRow, "number" | "title" | "href" | "detail" | "button"> & { mark: NonNullable<WorkRow["mark"]> }): WorkRow {
  return {
    key,
    ...parts,
    symbol: "plan",
    word: parts.mark.word,
    track: [],
    trackWords: "",
    chip: null,
    place: null,
    row: null,
    start: null,
    agentHref: null,
    pull: null,
    menu: { move: false, startNow: false, confirm: null, remove: false, release: false },
    parent: null,
    chips: [],
    run: null,
    go: null,
  };
}

/** Needs you's rows that are no piece of work (#7600), each with its one button. */
export function waitRows(waits: Waits, input: Pick<WorkInput, "now" | "owner" | "reader">): WorkRow[] {
  const reader = { githubId: input.reader, owner: input.owner };
  return [
    ...waits.asks.map((card) =>
      waitRow(`card-${card.id}`, {
        number: card.issue,
        title: card.question,
        href: hrefOf({ isPull: false, number: card.issue }),
        mark: { symbol: "wt", word: card.finding ? "Finding waits for an answer" : "Question waits for an answer" },
        detail: [`#${card.issue}${card.title ? ` ${card.title}` : ""}`, `${card.byLabel} asked`, agoInline(card.askedAt, input.now)].join(" · "),
        button: { kind: "answer", card: cardView(card) },
      }),
    ),
    ...waits.gaps.map((group) => {
      const said = gapRowWords(group, reader, input.now);
      return waitRow(group.key, {
        number: said.number,
        title: said.title,
        href: said.href,
        mark: { symbol: "bad", word: "Stopped an agent" },
        detail: `${said.detail} · ${said.place}`,
        button: said.grant.length ? { kind: "grant", gaps: said.grant } : null,
      });
    }),
    ...waits.agents.map((agent) =>
      waitRow(`agent-${agent.id}`, {
        number: agent.workingOn,
        title: workTitle(agent),
        href: agentHref(agent.id),
        mark: { symbol: agent.summary.symbol, word: agent.summary.words },
        detail: [agent.label, `last call ${agoInline(agent.lastSeenAt, input.now)}`].join(" · "),
        // An agent on a stuck claim is not here: the stuck row is that claim's one home, with its fix (`waitsOf`).
        button: { kind: "open", label: "Open agent", href: agentHref(agent.id) },
      }),
    ),
  ];
}

/** A card answered today, as a quiet row of Done today: the question, the answer, who, leading to its issue. */
function answeredRow(card: Card, now: Date): WorkRow {
  const resume = resumeLine(card);
  const said = saidOf(card);
  const row = waitRow(`answered-${card.id}`, {
    number: card.issue,
    title: card.question,
    href: hrefOf({ isPull: false, number: card.issue }),
    mark: { symbol: "ok", word: "Answered" },
    detail: [answerLine(card), ...(card.answeredBy ? [card.answeredBy] : []), `${card.byLabel} asked`, ...(resume ? [resume] : []), ...(card.answeredAt ? [agoInline(card.answeredAt, now)] : [])].join(" · "),
    button: null,
  });
  // What the person said in the chat that passed the answer on (#7019), under the row's line.
  return said ? { ...row, said } : row;
}

/** `GET /work.json`: every piece of work in its section, with every word it shows. */
export function workData(whole: WorkInput): WorkData {
  // A Stitch pull request, and a review in line or running on one, is a row of the Stitch section alone (#7758). A review
  // goes to the front of the line, so the places Up next numbers are counted without the reviews ahead of them.
  const reviewPlaces = whole.line.flatMap((row) => (row.kind === "review" && row.place !== null ? [row.place] : []));
  const input: WorkInput = {
    ...whole,
    pulls: whole.pulls.filter((pull) => pull.author !== STITCH_LOGIN),
    line: whole.line
      .filter((row) => row.kind !== "review")
      .map((row) => (row.place !== null && reviewPlaces.some((place) => place < (row.place as number)) ? { ...row, place: row.place - reviewPlaces.filter((place) => place < (row.place as number)).length } : row)),
    running: whole.running.filter((start) => start.start.kind !== "review"),
  };
  const stitch = stitchRows(whole.pulls, whole.stitch ?? { held: new Map(), reviews: new Map() }, { line: whole.line, running: whole.running.map((one) => one.start) }, whole.owner, whole.now, whole.reader);
  const pieces = new Map<string, Piece>();
  const take = (key: string, number: number | null, isPull: boolean) => {
    const found = pieces.get(key);
    if (found) return found;
    const made = piece(key, number, isPull);
    pieces.set(key, made);
    return made;
  };
  const named = (one: Piece, title: string | null) => {
    if (!one.title && title) one.title = title;
  };

  // A pull request belongs to the first issue it closes that has a row of its own; a fix on it goes where it goes.
  const issuesWithWork = new Set<number>([
    ...input.line.filter((row) => row.kind !== "chore" && row.issue !== null).map((row) => row.issue as number),
    ...input.running.filter((start) => start.start.kind !== "chore" && start.start.issue !== null).map((start) => start.start.issue as number),
    ...input.cards.filter(isWorkPlan).map((card) => card.issue),
  ]);
  // Each pull request's row, decided once: the first one (newest first) closing an issue with work is that issue's row's;
  // any other is its own row, and a fix or a stack on it goes there too.
  const homeOf = new Map<number, number>();
  const claimed = new Set<number>();
  for (const pull of input.pulls) {
    const issue = pull.closes.find((one) => issuesWithWork.has(one) && !claimed.has(one));
    if (issue === undefined) continue;
    claimed.add(issue);
    homeOf.set(pull.number, issue);
  }
  const pullHome = (number: number) => {
    const issue = homeOf.get(number);
    return issue !== undefined ? take(issueKey(issue), issue, false) : take(pullKey(number), number, true);
  };

  for (const row of input.line) {
    const one = row.issue === null ? take(`row-${row.id}`, null, false) : row.kind === "chore" ? pullHome(row.issue) : take(issueKey(row.issue), row.issue, false);
    one.rows.push(row);
    if (row.kind !== "chore") named(one, row.title);
  }
  for (const start of input.running) {
    const issue = start.start.issue;
    const one = issue === null ? take(`start-${start.start.start}`, null, false) : start.start.kind === "chore" ? pullHome(issue) : take(issueKey(issue), issue, false);
    one.starts.push(start);
    if (start.start.kind !== "chore") named(one, start.start.title);
  }
  const mayAnswerCards = input.cards.filter((card) => isWorkPlan(card) && card.state === "open");
  for (const card of mayAnswerCards) {
    const one = take(issueKey(card.issue), card.issue, false);
    one.card ??= card;
    named(one, card.title);
  }
  for (const pull of input.pulls) {
    const one = pullHome(pull.number);
    one.pull = pull;
    named(one, pull.title);
  }
  for (const merged of input.merged) {
    const issue = merged.closes.find((one) => pieces.has(issueKey(one)));
    const one = issue !== undefined ? take(issueKey(issue), issue, false) : take(pullKey(merged.number), merged.number, true);
    // An issue whose work goes on (a second pull request, a start) is not done because one pull request merged.
    if (one.rows.length || one.starts.length || one.pull || one.card) continue;
    one.merged = merged;
    named(one, merged.title);
  }

  // A row still in line on work that also runs (a fix pressed with no slot free, on an issue whose build is running) is its
  // own row of Up next, so its place shows and the owner can move it, as the line always could be.
  for (const one of [...pieces.values()]) {
    if (!one.starts.length || !one.rows.length) continue;
    for (const row of one.rows) {
      const alone = take(`row-${row.id}`, row.issue, row.kind === "chore");
      alone.rows.push(row);
      named(alone, row.kind === "chore" ? (row.issue !== null ? (input.pulls.find((pull) => pull.number === row.issue)?.title ?? null) : null) : one.title);
    }
    one.rows = [];
  }

  // Everything stuck has one home (#7646): the row it is already part of, marked Stuck, else a stuck claim's row of its own.
  // A claim is its pull request's row when it has one open (the pull request is its fix), else its issue's.
  const pullPiece = (number: number) => [...pieces.values()].find((one) => one.pull?.number === number);
  const stalled: Extract<StuckItem, { kind: "claim" }>[] = [];
  for (const item of input.stuck) {
    if (item.kind === "pull") {
      // Every open pull request is a row, so a stuck one is marked on its own; a claim on the same row says more, and stays.
      const one = pullPiece(item.number);
      if (one) one.stuck ??= item;
      continue;
    }
    const one = (item.fixPull !== null ? pullPiece(item.fixPull) : undefined) ?? pieces.get(issueKey(item.number));
    // A row holds one stuck claim: a second claim on the same pull request (one closing both issues) is a row of its own.
    if (one && !one.merged && one.stuck?.kind !== "claim") one.stuck = item;
    else stalled.push(item);
  }

  // The pull request each one is stacked on: its base is another open pull request's branch.
  const byHead = new Map<string, number>();
  for (const pull of input.pulls) if (pull.facts?.headRef) byHead.set(pull.facts.headRef, pull.number);
  const stackedOn = new Map<number, string>();
  for (const pull of input.pulls) {
    const below = pull.facts?.baseRef ? byHead.get(pull.facts.baseRef) : undefined;
    if (below !== undefined && below !== pull.number) stackedOn.set(pull.number, pullHome(below).key);
  }
  // An issue's row, when it has one; any key at all for an issue that is not a row, so a chip can name it.
  const keyOfIssue = (issue: number) => {
    if (pieces.has(issueKey(issue))) return issueKey(issue);
    const pull = [...pieces.values()].find((one) => one.pull?.closes.includes(issue) || one.merged?.closes.includes(issue));
    return pull ? pull.key : issueKey(issue);
  };

  const built = [...pieces.values()].map((one) => {
    const fix = one.pull ? (input.fixes.get(one.pull.number) ?? null) : null;
    const mayAnswer = one.card !== null;
    const symbol = symbolOf(one);
    const track = trackOf(one, fix, mayAnswer);
    // A stuck row keeps its own button; one with none is given the stuck claim's fix, so it is in Needs you (#7646).
    const button = buttonOf(one, fix, mayAnswer) ?? (one.stuck?.kind === "claim" ? stuckButton(one.stuck) : null);
    const firstRow = one.rows[0];
    const start = one.starts[0];
    const section: WorkSection = button ? "needs_you" : one.merged ? "done" : one.starts.length ? "running" : one.rows.length ? "up_next" : one.pull ? "running" : "up_next";
    const row: WorkRow = {
      key: one.key,
      number: one.number,
      title: one.title ?? (one.number === null ? kindTitle(firstRow?.kind ?? start?.start.kind ?? "plan") : `#${one.number}`),
      href: one.number === null ? null : hrefOf({ isPull: one.isPull, number: one.number }),
      symbol,
      mark: one.stuck ? STUCK_MARK : null,
      word: one.stuck ? stuckWord(one.stuck, input.now) : wordOf(one, fix, symbol),
      detail: [detailOf(one, input.now), ...(one.stuck ? saidWords(one.stuck) : [])].filter(Boolean).join(" · "),
      track: TRACK_STOPS.map((name) => ({ name, state: track[name] })),
      trackWords: trackWords(track),
      button,
      // A press's chip says what came of it (#7182); once it has ended it is history, and only beside a button that is back.
      chip: fix?.kind === "pressed" && (fix.press.open || fix.again) ? chipOf(fix.press) : null,
      place: section === "up_next" ? (firstRow?.place ?? null) : null,
      row: firstRow?.id ?? start?.start.row ?? null,
      // The start Release frees: the stuck one this reader may release, so the start checked is the start sent.
      // Move to another account sends the paused one (#7732).
      start: releasableOf(one, input)?.start.start ?? movableOf(one, input)?.start ?? start?.start.start ?? null,
      agentHref: agentOf(one),
      pull: one.pull ? { number: one.pull.number, href: hrefOf({ isPull: true, number: one.pull.number }), githubHref: githubUrl(one.pull.number, true) } : one.merged ? { number: one.merged.number, href: hrefOf({ isPull: true, number: one.merged.number }), githubHref: githubUrl(one.merged.number, true) } : null,
      menu: menuOf(one, input),
      parent: null,
      chips: [],
      run: section === "running" ? runOf(one, input.now) : null,
      go: goOf(one, input),
    };
    return { one, row, section, waits: one.merged ? [] : waitsOfPiece(one, stackedOn, keyOfIssue) };
  });
  // What waits on the reader that is no piece of work, the stuck claims that are no row (#7646), and the cards answered
  // today (#7600): rows of their own. A claim paused on its account's usage, with no row of its own, waits under Running.
  // One home here too: not beside its issue's row, nor beside its own pull request's row (the one it names, or one closing it).
  const onWork = (one: OutOfUsage) => pieces.has(issueKey(one.number)) || [...pieces.values()].some((each) => each.pull !== null && (each.pull.number === one.pull || each.pull.closes.includes(one.number)));
  const paused = (input.paused ?? []).filter((one) => !onWork(one) && !input.stuck.some((item) => item.kind === "claim" && item.number === one.number));
  const other = [
    ...waitRows(waitsOf(input.cards, input.waiting, stuckClaimsOf(input.stuck)), input).map((row) => ({ row, section: "needs_you" as WorkSection, at: 0 })),
    ...stalled.map((claim) => ({ row: stallRow(claim, input.now), section: "needs_you" as WorkSection, at: 0 })),
    ...paused.map((one) => ({ row: pausedRow(one, movableOn(one.number, input)), section: "running" as WorkSection, at: 0 })),
    ...input.answered.map((card) => ({ row: answeredRow(card, input.now), section: "done" as WorkSection, at: card.answeredAt?.getTime() ?? 0 })),
  ];

  const sectionOf = new Map(built.map((each) => [each.row.key, each.section]));
  const titleOf = (key: string, number: number) => pieces.get(key)?.title ?? input.titles.get(number) ?? `#${number}`;
  // The row the key names says what a chip shows, so its number, title and link are one thing's.
  const chipFor = (wait: { key: string; number: number }): WorkChip => {
    const target = pieces.get(wait.key);
    if (target && target.number !== null) return { number: target.number, title: target.title ?? `#${target.number}`, href: hrefOf({ isPull: target.isPull, number: target.number }) };
    return { number: wait.number, title: titleOf(wait.key, wait.number), href: hrefOf({ isPull: false, number: wait.number }) };
  };
  const parentChip = new Map<string, WorkChip>();
  for (const each of built) {
    const parent = each.waits.find((wait) => sectionOf.get(wait.key) === each.section);
    each.row.parent = parent?.key ?? null;
    if (parent) parentChip.set(each.row.key, chipFor(parent));
    each.row.chips = each.waits.filter((wait) => wait.key !== parent?.key).map(chipFor);
  }

  const order = (section: WorkSection) => {
    const rows: { one: Piece; row: WorkRow; at: number }[] = [
      ...built.filter((each) => each.section === section).map((each) => ({ one: each.one, row: each.row, at: each.one.merged?.mergedAt.getTime() ?? 0 })),
      ...other.filter((each) => each.section === section).map((each) => ({ one: piece(each.row.key, each.row.number, false), row: each.row, at: each.at })),
    ];
    // By button; pieces of work (the rows with a track) by number, and the rest in the order they were read (newest question
    // and gap first: the sort is stable).
    if (section === "needs_you") rows.sort((a, b) => rankOf(a.row) - rankOf(b.row) || (a.row.track.length && b.row.track.length ? (a.row.number ?? 0) - (b.row.number ?? 0) : 0));
    // The starts in the order the queue holds them (queue.ts `runningStarts`), then the pull requests that move on their own, newest change first.
    const startAt = (each: (typeof rows)[number]) => (each.one.starts[0] ? input.running.indexOf(each.one.starts[0]) : Number.MAX_SAFE_INTEGER);
    if (section === "running") rows.sort((a, b) => startAt(a) - startAt(b) || (b.one.pull?.changedAt.getTime() ?? 0) - (a.one.pull?.changedAt.getTime() ?? 0));
    if (section === "up_next") rows.sort((a, b) => (a.row.place ?? Number.MAX_SAFE_INTEGER) - (b.row.place ?? Number.MAX_SAFE_INTEGER) || (a.one.rows[0]?.place ?? 0) - (b.one.rows[0]?.place ?? 0));
    if (section === "done") rows.sort((a, b) => b.at - a.at);
    // Up next stays in queue order, which is what a move names: a row hangs only under the row right above it (or under that
    // row's own parent), and any other wait there stays a chip.
    if (section === "up_next") return inLine(rows.map((each) => each.row), parentChip);
    return hung(rows.map((each) => each.row));
  };

  // Start all (#7017): every Needs you row whose open plan card recommends a building option, in the order drawn.
  const startable = order("needs_you").flatMap((row) => {
    const card = pieces.get(row.key)?.card;
    return card && card.state === "open" && recommendedBuild(card) !== null ? [card] : [];
  });
  return {
    atATime: input.atATime,
    startAll: startable.length >= 2 ? { count: startable.length, cards: startable.map((card) => card.id), label: startAllLabel(startable.length), note: goNote(startable.filter((card) => card.givesGo).map((card) => card.issue)) } : null,
    running: whole.running.filter((start) => !start.start.limitUntil || start.start.limitUntil.getTime() <= input.now.getTime()).length,
    owner: input.owner,
    // Needs you only when something does (Paul, 2026-12-10: "If nothing needs me, then there shouldn't be a needs me thing").
    // Stitch only when Stitch has a pull request open (#7758).
    sections: WORK_SECTIONS.map((key) => ({ key, ...WORK_SECTION_WORD[key], folded: key === "done", rows: key === "stitch" ? stitch : order(key) })).filter(
      (section) => (section.key !== "needs_you" && section.key !== "stitch") || section.rows.length > 0,
    ),
    synced: input.readAt ? `Copied from GitHub ${agoInline(input.readAt, input.now)}` : "Not copied from GitHub yet",
  };
}

/** What Work's sidebar count is: the rows Needs you draws for this reader. */
export const needsYouCount = (data: Pick<WorkData, "sections">): number => data.sections.find((section) => section.key === "needs_you")?.rows.length ?? 0;

/** Where a start went, said in place of a trip to the Work page (#7420): "#7420 added · 3rd up next". */
export function placedWords(issue: number, placed: { state: Placed["state"]; place?: number | null; reason?: string | null; already?: true }): string {
  if (placed.already) return `#${issue} was already ${placed.state === "started" ? "running" : "in line"}, so nothing was added.`;
  if (placed.state === "started") return `#${issue} started · running now`;
  if (placed.place === null || placed.place === undefined) return `#${issue} added · ${placed.reason ?? "waits on another issue first"}`;
  return `#${issue} added · ${ordinal(placed.place)} up next`;
}
