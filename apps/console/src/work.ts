/**
 * What the Work pages show, read from the console's own copy of GitHub
 * (src/github-copy.ts). Nothing here asks GitHub anything: a page is a query
 * or two against Postgres, so it opens at once and shows the same thing
 * whether or not GitHub is reachable.
 *
 * The tracker is large (about 1,400 open issues, 300 of them waiting for
 * triage), so every list here is cut to a length a person can read, says how
 * many there are in all, and can be narrowed.
 */

import type { Db } from "./db.js";
import { once } from "./timing.js";

type Label = { name: string; color: string };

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

/** An open pull request is ready or a draft; a closed one was merged or not. */
export type PullState = "open" | "draft" | "merged" | "closed";

export const PULL_WORD: Record<PullState, string> = { open: "Open", draft: "Draft", merged: "Merged", closed: "Closed, not merged" };

const names = (labels: readonly Label[]) => labels.map((label) => label.name);

/**
 * An issue's state, from the labels the tracker's board is made of
 * (docs/ci-cd/github-pm.md). `parked` is a hold on top of a state: it hides
 * an issue from the backlog and from triage, never work already under way.
 */
export function stateOf(row: { state: string; state_reason: string | null; labels: readonly Label[] }): WorkState {
  if (row.state !== "open") return row.state_reason === "not_planned" || row.state_reason === "duplicate" ? "dropped" : "done";
  const has = new Set(names(row.labels));
  if (has.has("in-review")) return "in_review";
  if (has.has("in-progress")) return "in_progress";
  if (has.has("parked")) return "parked";
  if (has.has("triage")) return "triage";
  return "backlog";
}

const pullStateOf = (row: { state: string; draft: boolean; merged_at: unknown }): PullState =>
  row.merged_at ? "merged" : row.state !== "open" ? "closed" : row.draft ? "draft" : "open";

/** "[Epic] Developer console" and "Epic: every screen" are shown without the tag. */
const epicName = (title: string) => title.replace(/^\s*(?:\[epic\]|epic:)\s*/i, "");

const HUMAN = /^\s*(?:\[[^\]]*\]\s*)*\[human\]\s*/i;

/** A `[human]` issue is done by a person, by hand; the tag is shown as a chip, not in the title. */
const byHand = (title: string, labels: readonly Label[]) => isByHand(title, names(labels));
/** The same test on label names, for code that reads GitHub's labels as names (stalls.ts, github-act.ts). */
export function isByHand(title: string, labels: readonly string[]): boolean {
  return HUMAN.test(title) || labels.includes("human");
}

/** "Account B" for a `claimed:account-b` label: which agent account has taken the issue. */
function claimedBy(labels: readonly string[]): string | null {
  const claim = labels.find((label) => label.startsWith("claimed:"))?.slice("claimed:".length);
  if (!claim) return null;
  const words = claim.split("-").filter(Boolean);
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ") || null;
}

export interface IssueRow {
  number: number;
  title: string;
  state: WorkState;
  /** `P1` to `P4`, when the issue has one. */
  priority: string | null;
  incident: boolean;
  byHand: boolean;
  /** True when other issues sit under this one. */
  isEpic: boolean;
  /** `area:chat` and the like, without the prefix. */
  areas: string[];
  epic: { number: number; title: string } | null;
  assignees: string[];
  /** The agent account holding it ("Account B"), from its `claimed:account-b` label. */
  claimedBy: string | null;
  /** The open pull request that says it closes this issue. */
  pull: number | null;
  askedBy: string;
  changedAt: Date;
}

interface IssueRecord {
  number: number;
  title: string;
  state: string;
  state_reason: string | null;
  labels: Label[];
  assignees: string[];
  asked_by: string | null;
  author_login: string | null;
  updated_at: Date | string;
  parent_number: number | null;
  parent_title: string | null;
  is_epic: boolean;
}

const ISSUE_COLUMNS =
  "i.number, i.title, i.state, i.state_reason, i.labels, i.assignees, i.asked_by, i.author_login, i.updated_at, i.parent_number, p.title as parent_title, " +
  "exists (select 1 from console.github_items c where c.parent_number = i.number and not c.is_pull) as is_epic";
const ISSUE_FROM = "console.github_items i left join console.github_items p on p.number = i.parent_number";

/**
 * The name each account goes by, learned from the copy: when more than half
 * of what an account opened names one person on its "Asked by" line, that is
 * the account's own name. So an issue with no such line is asked by "Paul", not
 * by a login that would sit beside "Paul" as if it were someone else.
 */
const OWN_NAME_SAMPLES = 10;
const OWN_NAME_SHARE = 0.5;
// The names change only when the copy is written, so they are worked out once for each state of the copy, not on every page.
const namesKept = new WeakMap<Db, { stamp: string; names: Map<string, string> }>();
async function ownNames(db: Db): Promise<Map<string, string>> {
  const { rows: sync } = await db.query<{ stamp: string | null }>(
    "select concat_ws(' ', last_read_at, last_delivery_at, full_copy_at) as stamp from console.github_sync",
  );
  const stamp = sync[0]?.stamp ?? "";
  const kept = namesKept.get(db);
  if (kept && kept.stamp === stamp) return kept.names;
  const { rows } = await db.query<{ author_login: string; asked_by: string; items: string | number }>(
    "select author_login, asked_by, count(*) as items from console.github_items where author_login is not null and asked_by is not null group by author_login, asked_by",
  );
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.author_login, (totals.get(row.author_login) ?? 0) + Number(row.items));
  const own = new Map<string, string>();
  for (const row of rows) {
    const total = totals.get(row.author_login) ?? 0;
    if (total >= OWN_NAME_SAMPLES && Number(row.items) / total > OWN_NAME_SHARE) own.set(row.author_login, row.asked_by);
  }
  namesKept.set(db, { stamp, names: own });
  return own;
}
/** An account by its own name where one is known, else its login. */
const nameOf = (login: string | null, own: ReadonlyMap<string, string>) => (login === null ? "Unknown" : (own.get(login) ?? login));

/** The name the tracker knows an account by, where it has one: what the console writes on an "Asked by" line. */
export const nameFor = async (db: Db, login: string): Promise<string> => nameOf(login, await ownNames(db));

/** Who is on an issue: the people assigned, else the agent account that claimed it. The filter and its choices read this; the column draws the same rule. */
const onIt = (issue: Pick<IssueRow, "assignees" | "claimedBy">): string[] =>
  issue.assignees.length > 0 ? issue.assignees : issue.claimedBy ? [issue.claimedBy] : [];

function toIssue(record: IssueRecord, pulls: ReadonlyMap<number, number>, own: ReadonlyMap<string, string>): IssueRow {
  const labels = names(record.labels);
  return {
    number: record.number,
    title: epicName(record.title.replace(HUMAN, "")),
    state: stateOf(record),
    priority: labels.find((label) => /^P[1-4]$/.test(label)) ?? null,
    incident: labels.includes("incident"),
    byHand: byHand(record.title, record.labels),
    isEpic: record.is_epic,
    areas: labels.filter((label) => label.startsWith("area:")).map((label) => label.slice(5)),
    epic: record.parent_number === null ? null : { number: record.parent_number, title: epicName(record.parent_title ?? `#${record.parent_number}`) },
    assignees: record.assignees,
    claimedBy: claimedBy(labels),
    pull: pulls.get(record.number) ?? null,
    askedBy: record.asked_by ?? nameOf(record.author_login, own),
    changedAt: new Date(record.updated_at),
  };
}

/** Which open pull request says it closes which issue; the newest wins. */
async function openPullsByIssue(db: Db): Promise<Map<number, number>> {
  const { rows } = await db.query<{ number: number; closes: number[] }>(
    "select number, closes from console.github_items where is_pull and state = 'open' and closes <> '[]'::jsonb order by number",
  );
  const pulls = new Map<number, number>();
  for (const row of rows) for (const issue of row.closes) pulls.set(issue, row.number);
  return pulls;
}

/** Which of these issues the copy holds, so a page links only to the ones it can show. */
export async function copiedAmong(db: Db, numbers: readonly number[]): Promise<Set<number>> {
  if (numbers.length === 0) return new Set();
  const { rows } = await db.query<{ number: number }>("select number from console.github_items where number = any($1::int[])", [[...numbers]]);
  return new Set(rows.map((row) => row.number));
}

/** Whether anything has been copied from GitHub yet, and when GitHub was last read. */
export async function copyRead(db: Db): Promise<{ copied: boolean; readAt: Date | null }> {
  const { rows } = await db.query<{ last_read_at: Date | string | null; copied: boolean }>(
    "select last_read_at, exists (select 1 from console.github_items) as copied from console.github_sync",
  );
  return { copied: rows[0]?.copied === true, readAt: rows[0]?.last_read_at ? new Date(rows[0].last_read_at) : null };
}

export const byPriorityThenChange = (a: IssueRow, b: IssueRow) =>
  Number(b.incident) - Number(a.incident) || (a.priority ?? "P9").localeCompare(b.priority ?? "P9") || b.changedAt.getTime() - a.changedAt.getTime();
export const byChange = (a: { changedAt: Date }, b: { changedAt: Date }) => b.changedAt.getTime() - a.changedAt.getTime();

/** Where an issue or a pull request opens in the console. */
export const hrefOf = (linked: { isPull: boolean; number: number }) => `/${linked.isPull ? "pulls" : "issues"}/${linked.number}`;

export const SECTIONS = ["in_review", "in_progress", "backlog", "triage", "parked"] as const;
export type Section = (typeof SECTIONS)[number];

/** How many rows a section shows among the others, and alone. */
const ROWS: Record<Section, number> = { in_review: 50, in_progress: 50, backlog: 25, triage: 10, parked: 0 };
export const ROWS_ALONE = 200;

export interface IssueFilter {
  priority?: string;
  area?: string;
  /** An epic's number: the issues under it, at any depth. */
  epic?: number;
  askedBy?: string;
  /** A login, or `none` for issues nobody is on. */
  onIt?: string;
  /** Show this section alone, at length; `by_hand` shows the open `[human]` issues instead, whatever their state (#7076). */
  show?: Section | "by_hand";
}

export interface IssueBoard {
  /** False until the first issue has been copied. */
  copied: boolean;
  sections: { state: Section; total: number; rows: IssueRow[] }[];
  /** With `show: "by_hand"`: the open issues done by hand, not parked, by priority then last change; `sections` is then empty. */
  byHand: { total: number; rows: IssueRow[] } | null;
  /** How many of the filtered issues each of Issues' two views holds: its links' numbers, never a sidebar badge (#7076). */
  views: { by_hand: number; triage: number };
  /** What the filter menu offers, most used first. */
  choices: {
    areas: string[];
    epics: { number: number; title: string }[];
    askedBy: string[];
    onIt: string[];
  };
  /** The filtered epic's name, for its chip. */
  epicTitle: string | null;
  readAt: Date | null;
}

const mostUsed = (values: Iterable<string>, limit: number) => {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([value]) => value);
};

/** Every issue number under an epic, at any depth, from each issue's parent. */
function under(epic: number, parents: readonly { number: number; parent_number: number | null }[]): Set<number> {
  const children = new Map<number, number[]>();
  for (const row of parents) {
    if (row.parent_number === null) continue;
    const list = children.get(row.parent_number);
    if (list) list.push(row.number);
    else children.set(row.parent_number, [row.number]);
  }
  const found = new Set<number>();
  const walk = [epic];
  while (walk.length) {
    for (const child of children.get(walk.pop() as number) ?? []) {
      if (!found.has(child)) {
        found.add(child);
        walk.push(child);
      }
    }
  }
  return found;
}

/** An epic and every issue under it, at any depth: the same walk the board's epic filter makes, with the epic itself. */
export async function underEpic(db: Db, epic: number): Promise<number[]> {
  const { rows } = await db.query<{ number: number; parent_number: number | null }>("select number, parent_number from console.github_items where not is_pull and parent_number is not null");
  return [epic, ...under(epic, rows)];
}

/** Every open issue that is work, as a row. The board and what waits on a person (home.ts) both start here. */
export async function openIssues(db: Db): Promise<IssueRow[]> {
  const [{ rows: records }, pulls, own] = await Promise.all([
    db.query<IssueRecord>(`select ${ISSUE_COLUMNS} from ${ISSUE_FROM} where not i.is_pull and i.state = 'open'`),
    openPullsByIssue(db),
    ownNames(db),
  ]);
  // The routines' own bookkeeping issues are infrastructure, not work.
  return records.filter((record) => !names(record.labels).includes("routine-state")).map((record) => toIssue(record, pulls, own));
}

export async function issueBoard(db: Db, filter: IssueFilter = {}): Promise<IssueBoard> {
  const [all, read] = await Promise.all([openIssues(db), copyRead(db)]);

  let inEpic: Set<number> | null = null;
  let epicTitle: string | null = null;
  if (filter.epic !== undefined) {
    const { rows: parents } = await db.query<{ number: number; parent_number: number | null; title: string }>(
      "select number, parent_number, title from console.github_items where not is_pull and (parent_number is not null or number = $1)",
      [filter.epic],
    );
    inEpic = under(filter.epic, parents);
    epicTitle = epicName(parents.find((row) => row.number === filter.epic)?.title ?? `#${filter.epic}`);
  }
  const kept = all.filter(
    (issue) =>
      (!filter.priority || issue.priority === filter.priority) &&
      (!filter.area || issue.areas.includes(filter.area)) &&
      (!inEpic || inEpic.has(issue.number)) &&
      (!filter.askedBy || issue.askedBy === filter.askedBy) &&
      (!filter.onIt || (filter.onIt === "none" ? onIt(issue).length === 0 : onIt(issue).includes(filter.onIt))),
  );

  const narrowed = Boolean(filter.priority || filter.area || inEpic || filter.askedBy || filter.onIt);
  // A parked issue is held on purpose, so it is not waiting on anyone's hands. Unlike home.ts's `by_hand` kind, an incident done
  // by hand is listed too: this view is every [human] issue, while home.ts files an incident under Incidents alone.
  const handIssues = kept.filter((issue) => issue.byHand && issue.state !== "parked").sort(byPriorityThenChange);
  const sections = SECTIONS.filter((state) => !filter.show || filter.show === state).map((state) => {
    const rows = kept.filter((issue) => issue.state === state).sort(state === "backlog" ? byPriorityThenChange : byChange);
    // A narrowed board has little in each section, so none is held back.
    const limit = filter.show ? ROWS_ALONE : narrowed ? Math.max(ROWS[state], 50) : ROWS[state];
    return { state, total: rows.length, rows: rows.slice(0, limit) };
  });

  const epics = new Map<number, string>();
  for (const issue of all) if (issue.epic) epics.set(issue.epic.number, issue.epic.title);
  const epicUse = mostUsed(
    all.flatMap((issue) => (issue.epic ? [String(issue.epic.number)] : [])),
    8,
  );
  return {
    copied: read.copied,
    sections,
    byHand: filter.show === "by_hand" ? { total: handIssues.length, rows: handIssues.slice(0, ROWS_ALONE) } : null,
    views: { by_hand: handIssues.length, triage: kept.filter((issue) => issue.state === "triage").length },
    choices: {
      areas: mostUsed(
        all.flatMap((issue) => issue.areas),
        12,
      ),
      epics: epicUse.map((number) => ({ number: Number(number), title: epics.get(Number(number)) ?? `#${number}` })),
      askedBy: mostUsed(
        all.map((issue) => issue.askedBy),
        6,
      ),
      onIt: mostUsed(all.flatMap(onIt), 6),
    },
    epicTitle,
    readAt: read.readAt,
  };
}

export interface IssueChoices {
  /** Every `area:` label the tracker uses, the most used first. */
  areas: string[];
  /** The open epics, the ones with the most open work under them first. */
  epics: { number: number; title: string }[];
}

/** What a new issue can be given. */
export async function issueChoices(db: Db): Promise<IssueChoices> {
  const [{ rows: areas }, { rows: epics }] = await Promise.all([
    db.query<{ name: string }>(
      "select l->>'name' as name from console.github_items i, jsonb_array_elements(i.labels) l where not i.is_pull and l->>'name' like 'area:%' " +
        "group by 1 order by count(*) desc, 1 limit 40",
    ),
    db.query<{ number: number; title: string }>(
      "select i.number, i.title from console.github_items i join console.github_items c on c.parent_number = i.number and not c.is_pull " +
        "where not i.is_pull and i.state = 'open' group by i.number, i.title order by count(*) filter (where c.state = 'open') desc, i.number limit 60",
    ),
  ]);
  return { areas: areas.map((row) => row.name), epics: epics.map((row) => ({ number: row.number, title: epicName(row.title).replace(HUMAN, "") })) };
}

// ── Roadmap ──────────────────────────────────────────────────────────────────

export interface RoadmapNode {
  number: number;
  title: string;
  state: WorkState;
  /** An epic: an issue with issues under it. */
  children: RoadmapNode[];
  /** Issues under this one at any depth that are finished, and all of them; ones closed as not planned are in neither. */
  done: number;
  total: number;
  /** When work on it started and, once nothing under it is open, when it ended. */
  startedAt: Date;
  endedAt: Date | null;
}

export interface Roadmap {
  /** Open epics that are under no other epic, the ones with work under way first. */
  epics: RoadmapNode[];
  /** How many epics are finished, which the page counts and does not list. */
  finished: number;
}

interface TreeRecord {
  number: number;
  title: string;
  state: string;
  state_reason: string | null;
  labels: Label[];
  parent_number: number | null;
  created_at: Date | string;
  closed_at: Date | string | null;
}

const ACTIVE: ReadonlySet<WorkState> = new Set<WorkState>(["in_review", "in_progress"]);
/** Unfinished work first, the furthest along at the top; then what is done. */
const STATE_ORDER: Record<WorkState, number> = { in_review: 0, in_progress: 1, backlog: 2, triage: 3, parked: 4, done: 5, dropped: 6 };

export async function roadmap(db: Db): Promise<Roadmap> {
  const { rows } = await db.query<TreeRecord>(
    "select i.number, i.title, i.state, i.state_reason, i.labels, i.parent_number, i.created_at, i.closed_at from console.github_items i " +
      "where not i.is_pull and (i.parent_number is not null or exists (select 1 from console.github_items c where c.parent_number = i.number and not c.is_pull))",
  );
  const byNumber = new Map(rows.map((row) => [row.number, row]));
  const childrenOf = new Map<number, TreeRecord[]>();
  for (const row of rows) {
    if (row.parent_number === null || !byNumber.has(row.parent_number)) continue;
    const list = childrenOf.get(row.parent_number);
    if (list) list.push(row);
    else childrenOf.set(row.parent_number, [row]);
  }

  // GitHub refuses a sub-issue loop, but a copy read in the middle of a move could hold one.
  const build = (row: TreeRecord, above: ReadonlySet<number>): RoadmapNode => {
    const state = stateOf(row);
    const path = new Set(above).add(row.number);
    const children = (childrenOf.get(row.number) ?? [])
      .filter((child) => !path.has(child.number))
      .map((child) => build(child, path))
      .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.number - b.number);
    let done = 0;
    let total = 0;
    let startedAt = new Date(row.created_at);
    let endedAt: Date | null = row.closed_at ? new Date(row.closed_at) : null;
    let open = row.state === "open";
    for (const child of children) {
      if (child.children.length > 0) {
        done += child.done;
        total += child.total;
      } else if (child.state !== "dropped") {
        total += 1;
        if (child.state === "done") done += 1;
      }
      if (child.startedAt < startedAt) startedAt = child.startedAt;
      if (child.endedAt === null) open = open || child.state !== "dropped";
      else if (!endedAt || child.endedAt > endedAt) endedAt = child.endedAt;
    }
    return { number: row.number, title: epicName(row.title).replace(HUMAN, ""), state, children, done, total, startedAt, endedAt: open ? null : endedAt };
  };

  const tops = rows.filter((row) => childrenOf.has(row.number) && (row.parent_number === null || !byNumber.has(row.parent_number)));
  const built = tops.map((row) => build(row, new Set()));
  const active = (node: RoadmapNode): boolean => ACTIVE.has(node.state) || node.children.some(active);
  const open = built.filter((node) => node.state !== "done" && node.state !== "dropped");
  return {
    epics: open.sort((a, b) => Number(active(b)) - Number(active(a)) || b.total - b.done - (a.total - a.done) || a.number - b.number),
    finished: built.length - open.length,
  };
}

/** True when an epic, or anything under it, is being worked on now. */
export const underWay = (node: RoadmapNode): boolean => ACTIVE.has(node.state) || node.children.some(underWay);

// ── Pull requests ────────────────────────────────────────────────────────────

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

export interface PullRow {
  number: number;
  title: string;
  state: PullState;
  author: string;
  /** The issues its body says it closes. */
  closes: number[];
  askedBy: string;
  changedAt: Date;
  mergedAt: Date | null;
  /** Null when its details have never been read: opened and merged between two reads, or not read yet. */
  facts: PullFacts | null;
  /** For an open pull request that is not a draft. */
  ready: Readiness | null;
}

export const MERGED_DAYS = 7;
const MERGED_ROWS = 30;

export interface PullBoard {
  copied: boolean;
  /** Every open pull request that is not a draft; `ready` on each says which of the three groups it is in. */
  open: PullRow[];
  drafts: PullRow[];
  /** Merged in the last week, newest first, cut to a readable length; `mergedTotal` is all of them. */
  merged: PullRow[];
  mergedTotal: number;
  readAt: Date | null;
}

/** The columns of `console.github_pulls` a page reads, for a query that joins it as `p`. All null when there is no row. */
const FACT_COLUMNS =
  "p.head_ref, p.base_ref, p.additions, p.deletions, p.changed_files, p.mergeable, p.mergeable_state, p.auto_merge, " +
  "p.checks_total, p.checks_passed, p.checks_failed, p.checks_running, p.failed_checks, p.review, p.in_queue, p.read_at as facts_read_at";

interface FactRecord {
  head_ref: string | null;
  base_ref: string | null;
  additions: number | null;
  deletions: number | null;
  changed_files: number | null;
  mergeable: boolean | null;
  mergeable_state: string | null;
  auto_merge: boolean | null;
  checks_total: number | null;
  checks_passed: number | null;
  checks_failed: number | null;
  checks_running: number | null;
  failed_checks: string[] | null;
  review: PullFacts["review"];
  in_queue: boolean | null;
  facts_read_at: Date | string | null;
}

const factsOf = (record: FactRecord): PullFacts | null =>
  record.facts_read_at === null
    ? null
    : {
        headRef: record.head_ref,
        baseRef: record.base_ref,
        additions: record.additions ?? 0,
        deletions: record.deletions ?? 0,
        files: record.changed_files ?? 0,
        mergeable: record.mergeable,
        mergeableState: record.mergeable_state ?? "unknown",
        autoMerge: record.auto_merge === true,
        checks:
          record.checks_total === null
            ? null
            : {
                total: record.checks_total,
                passed: record.checks_passed ?? 0,
                failed: record.checks_failed ?? 0,
                running: record.checks_running ?? 0,
                failedNames: record.failed_checks ?? [],
              },
        review: record.review,
        inQueue: record.in_queue,
        readAt: new Date(record.facts_read_at),
      };

interface PullRecord extends FactRecord {
  number: number;
  title: string;
  state: string;
  draft: boolean;
  merged_at: Date | string | null;
  author_login: string | null;
  asked_by: string | null;
  closes: number[];
  updated_at: Date | string;
}

const PULLS =
  `select i.number, i.title, i.state, i.draft, i.merged_at, i.author_login, i.asked_by, i.closes, i.updated_at, ${FACT_COLUMNS} ` +
  "from console.github_items i left join console.github_pulls p on p.number = i.number where i.is_pull";

/**
 * Who wanted each pull request: the name its own body gives, else whoever
 * asked for the first issue it says it closes (in the order its body names
 * them), else its author. The list and a pull request's own page both ask here.
 */
async function pullAskers(
  db: Db,
  records: readonly { number: number; asked_by: string | null; closes: number[]; author_login: string | null }[],
): Promise<Map<number, string>> {
  const issues = [...new Set(records.flatMap((record) => (record.asked_by ? [] : record.closes)))];
  const [own, { rows }] = await Promise.all([
    ownNames(db),
    issues.length > 0
      ? db.query<{ number: number; asked_by: string }>("select number, asked_by from console.github_items where number = any($1::int[]) and asked_by is not null", [
          issues,
        ])
      : Promise.resolve({ rows: [] as { number: number; asked_by: string }[] }),
  ]);
  const asked = new Map(rows.map((row) => [row.number, row.asked_by]));
  return new Map(
    records.map((record) => [
      record.number,
      record.asked_by ?? record.closes.map((issue) => asked.get(issue)).find(Boolean) ?? nameOf(record.author_login, own),
    ]),
  );
}

async function toPulls(db: Db, records: readonly PullRecord[]): Promise<PullRow[]> {
  const askers = await pullAskers(db, records);
  return records.map((record) => {
    const state = pullStateOf(record);
    const facts = factsOf(record);
    return {
      number: record.number,
      title: record.title,
      state,
      author: record.author_login ?? "Unknown",
      closes: record.closes,
      askedBy: askers.get(record.number) ?? "Unknown",
      changedAt: new Date(record.updated_at),
      mergedAt: record.merged_at ? new Date(record.merged_at) : null,
      facts,
      ready: state === "open" ? readinessOf(facts) : null,
    };
  });
}

export function pullBoard(db: Db, now: Date): Promise<PullBoard> {
  // The sidebar, what waits and the Pull requests page each read it; one page reads it once (timing.ts).
  return once("pullBoard", () => readPullBoard(db, now));
}

async function readPullBoard(db: Db, now: Date): Promise<PullBoard> {
  const since = new Date(now.getTime() - MERGED_DAYS * 86_400_000);
  const [{ rows: open }, { rows: merged }, { rows: count }, read] = await Promise.all([
    db.query<PullRecord>(`${PULLS} and i.state = 'open' order by i.updated_at desc`),
    db.query<PullRecord>(`${PULLS} and i.merged_at > $1 order by i.merged_at desc limit ${MERGED_ROWS}`, [since]),
    db.query<{ n: string | number }>("select count(*) as n from console.github_items where is_pull and merged_at > $1", [since]),
    copyRead(db),
  ]);
  const rows = await toPulls(db, [...open, ...merged]);
  return {
    copied: read.copied,
    open: rows.filter((row) => row.state === "open"),
    drafts: rows.filter((row) => row.state === "draft"),
    merged: rows.filter((row) => row.state === "merged"),
    mergedTotal: Number(count[0]?.n ?? 0),
    readAt: read.readAt,
  };
}

// ── One issue or pull request ────────────────────────────────────────────────

/** Another item, as a row on this one's page. */
export interface Linked {
  number: number;
  title: string;
  isPull: boolean;
  state: WorkState | PullState;
}

export interface Item {
  number: number;
  isPull: boolean;
  title: string;
  state: WorkState | PullState;
  body: string | null;
  author: string;
  askedBy: string;
  /** True when whoever asked for it is the account that opened it. */
  askedByAuthor: boolean;
  assignees: string[];
  /** The agent account holding an issue, as on the board. */
  claimedBy: string | null;
  labels: string[];
  priority: string | null;
  byHand: boolean;
  comments: number;
  createdAt: Date;
  changedAt: Date;
  closedAt: Date | null;
  epic: Linked | null;
  /** The issues under an epic, unfinished first. */
  children: Linked[];
  /** For an issue, the pull requests that say they close it; for a pull request, the issues it says it closes. */
  linked: Linked[];
  /** For an issue, the same pull requests with their way to a merge, newest first; empty for a pull request. */
  pulls: PullAt[];
  /** A pull request's way to a merge, as last read; null for an issue, and for a pull request never read. */
  facts: PullFacts | null;
  /** For an open pull request that is not a draft. */
  ready: Readiness | null;
}

interface LinkedRecord {
  number: number;
  title: string;
  is_pull: boolean;
  state: string;
  state_reason: string | null;
  draft: boolean;
  merged_at: Date | string | null;
  labels: Label[];
}

const LINKED_COLUMNS = "number, title, is_pull, state, state_reason, draft, merged_at, labels";

const toLinked = (record: LinkedRecord): Linked => ({
  number: record.number,
  title: record.is_pull ? record.title : epicName(record.title).replace(HUMAN, ""),
  isPull: record.is_pull,
  state: record.is_pull ? pullStateOf(record) : stateOf(record),
});

/** The issues and pull requests the copy holds among `numbers`, in one read: what a Hub message's #1234 references show (#6948, #7024). */
export async function linkedMany(db: Db, numbers: readonly number[]): Promise<Map<number, Linked>> {
  if (!numbers.length) return new Map();
  const { rows } = await db.query<LinkedRecord>(`select ${LINKED_COLUMNS} from console.github_items where number = any($1::int[])`, [[...new Set(numbers)]]);
  return new Map(rows.map((row) => [row.number, toLinked(row)]));
}

/**
 * What starts.ts `notStartable` reads of each item, for many at once (a Hub
 * answer's next steps, part 2 of #7024): one query, as linkedMany.
 */
export async function startFacts(db: Db, numbers: readonly number[]): Promise<Map<number, { number: number; isPull: boolean; state: string; labels: string[]; byHand: boolean }>> {
  if (!numbers.length) return new Map();
  const { rows } = await db.query<LinkedRecord>(`select ${LINKED_COLUMNS} from console.github_items where number = any($1::int[])`, [[...new Set(numbers)]]);
  return new Map(
    rows.map((row) => [row.number, { number: row.number, isPull: row.is_pull, state: toLinked(row).state, labels: names(row.labels), byHand: !row.is_pull && byHand(row.title, row.labels) }]),
  );
}

const linkedOrder = (linked: Linked) => (linked.isPull ? 0 : STATE_ORDER[linked.state as WorkState]);

export async function item(db: Db, number: number): Promise<Item | null> {
  const { rows } = await db.query<
    LinkedRecord &
      FactRecord & {
      body: string | null;
      author_login: string | null;
      asked_by: string | null;
      assignees: string[];
      comments: number;
      closes: number[];
      parent_number: number | null;
      created_at: Date | string;
      updated_at: Date | string;
      closed_at: Date | string | null;
    }
  >(
    `select ${LINKED_COLUMNS.split(", ").map((column) => `i.${column}`).join(", ")}, i.body, i.author_login, i.asked_by, i.assignees, i.comments, i.closes, i.parent_number, ` +
      `i.created_at, i.updated_at, i.closed_at, ${FACT_COLUMNS} from console.github_items i left join console.github_pulls p on p.number = i.number where i.number = $1`,
    [number],
  );
  const row = rows[0];
  if (!row) return null;
  const [parent, children, linked, pulls] = await Promise.all([
    row.parent_number === null
      ? Promise.resolve({ rows: [] as LinkedRecord[] })
      : db.query<LinkedRecord>(`select ${LINKED_COLUMNS} from console.github_items where number = $1`, [row.parent_number]),
    db.query<LinkedRecord>(`select ${LINKED_COLUMNS} from console.github_items where parent_number = $1 and not is_pull`, [number]),
    row.is_pull
      ? row.closes.length > 0
        ? db.query<LinkedRecord>(`select ${LINKED_COLUMNS} from console.github_items where number = any($1::int[]) and not is_pull order by number`, [row.closes])
        : Promise.resolve({ rows: [] as LinkedRecord[] })
      : db.query<LinkedRecord>(`select ${LINKED_COLUMNS} from console.github_items where is_pull and closes @> $1::jsonb order by number desc`, [
          JSON.stringify([number]),
        ]),
    row.is_pull ? Promise.resolve([] as PullAt[]) : pullsFor(db, { issues: [number] }),
  ]);
  const labels = names(row.labels);
  const authorName = nameOf(row.author_login, await ownNames(db));
  const asked = row.is_pull ? ((await pullAskers(db, [row])).get(row.number) ?? authorName) : (row.asked_by ?? authorName);
  const facts = row.is_pull ? factsOf(row) : null;
  return {
    number: row.number,
    isPull: row.is_pull,
    title: row.is_pull ? row.title : epicName(row.title.replace(HUMAN, "")),
    state: row.is_pull ? pullStateOf(row) : stateOf(row),
    body: row.body,
    author: row.author_login ?? "Unknown",
    askedBy: asked,
    askedByAuthor: asked === authorName,
    assignees: row.assignees,
    claimedBy: row.is_pull ? null : claimedBy(labels),
    labels: labels.filter((label) => !/^P[1-4]$/.test(label)),
    priority: labels.find((label) => /^P[1-4]$/.test(label)) ?? null,
    byHand: !row.is_pull && byHand(row.title, row.labels),
    comments: row.comments,
    createdAt: new Date(row.created_at),
    changedAt: new Date(row.updated_at),
    closedAt: row.closed_at ? new Date(row.closed_at) : null,
    epic: parent.rows[0] ? toLinked(parent.rows[0]) : null,
    children: children.rows.map(toLinked).sort((a, b) => linkedOrder(a) - linkedOrder(b) || a.number - b.number),
    linked: linked.rows.map(toLinked),
    pulls,
    facts,
    ready: row.is_pull && pullStateOf(row) === "open" ? readinessOf(facts) : null,
  };
}

/** What an agent's row needs of the item it works on: the item, the epic above it (itself, when it is one), and its pull request. */
export interface WorkOn {
  self: Linked;
  epic: Linked | null;
  pull: Linked | null;
}

/** Several items at once, in three queries however many there are, told by the same rules as `item`. */
export async function workOn(db: Db, numbers: readonly number[]): Promise<Map<number, WorkOn>> {
  const found = new Map<number, WorkOn>();
  if (numbers.length === 0) return found;
  const { rows } = await db.query<LinkedRecord & { parent_number: number | null; is_epic: boolean }>(
    `select ${LINKED_COLUMNS}, parent_number, exists (select 1 from console.github_items c where c.parent_number = i.number and not c.is_pull) as is_epic ` +
      "from console.github_items i where number = any($1::int[])",
    [[...numbers]],
  );
  const parents = [...new Set(rows.flatMap((row) => (row.parent_number === null ? [] : [row.parent_number])))];
  const issues = rows.filter((row) => !row.is_pull).map((row) => row.number);
  const [above, pulls] = await Promise.all([
    parents.length ? db.query<LinkedRecord>(`select ${LINKED_COLUMNS} from console.github_items where number = any($1::int[])`, [parents]) : Promise.resolve({ rows: [] as LinkedRecord[] }),
    issues.length
      ? db.query<LinkedRecord & { closes: number[] }>(
          `select ${LINKED_COLUMNS}, closes from console.github_items where is_pull and closes <> '[]'::jsonb ` +
            "and exists (select 1 from jsonb_array_elements_text(closes) c where c::int = any($1::int[])) order by number desc",
          [issues],
        )
      : Promise.resolve({ rows: [] as (LinkedRecord & { closes: number[] })[] }),
  ]);
  const epics = new Map(above.rows.map((row) => [row.number, toLinked(row)]));
  for (const row of rows) {
    const self = toLinked(row);
    // The open pull request, or else the newest: the rows arrive newest first.
    const closing = pulls.rows.filter((pull) => pull.closes.includes(row.number)).map(toLinked);
    found.set(row.number, {
      self,
      epic: (row.parent_number === null ? undefined : epics.get(row.parent_number)) ?? (row.is_epic ? self : null),
      pull: row.is_pull ? self : (closing.find((pull) => pull.state === "open" || pull.state === "draft") ?? closing[0] ?? null),
    });
  }
  return found;
}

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

/**
 * The pull requests made from any of these branches or saying they close any
 * of these issues, newest first, in one query however many are asked for.
 */
export async function pullsFor(db: Db, { issues = [], branches = [] }: { issues?: readonly number[]; branches?: readonly string[] }): Promise<PullAt[]> {
  if (issues.length === 0 && branches.length === 0) return [];
  const { rows } = await db.query<PullRecord>(
    `select i.number, i.title, i.state, i.draft, i.merged_at, i.author_login, i.asked_by, i.closes, i.updated_at, ${FACT_COLUMNS} ` +
      "from console.github_items i left join console.github_pulls p on p.number = i.number where i.is_pull and (" +
      "(p.head_ref is not null and p.head_ref = any($2::text[])) or " +
      "(i.closes <> '[]'::jsonb and exists (select 1 from jsonb_array_elements_text(i.closes) c where c::int = any($1::int[])))) order by i.number desc",
    [[...issues], [...branches]],
  );
  return rows.map((row) => ({
    number: row.number,
    title: row.title,
    state: pullStateOf(row),
    closes: row.closes,
    mergedAt: row.merged_at ? new Date(row.merged_at) : null,
    headRef: row.head_ref,
    facts: factsOf(row),
    author: row.author_login ?? "",
  }));
}

// ── Find ─────────────────────────────────────────────────────────────────────

export type FindKind = "all" | "issues" | "pulls";

export interface Found extends Linked {
  changedAt: Date;
}

const FIND_ROWS = 12;

/**
 * Issues and pull requests whose title holds every word asked for, or whose
 * number is the one asked for. Open ones first, then the most recently
 * changed. Titles and numbers only: nothing a member wrote is in the copy.
 */
/** A LIKE pattern for text that holds this word, with the word's own wildcards taken as letters. */
export const containing = (word: string) => `%${word.replace(/[\\%_]/g, "\\$&")}%`;

export async function find(db: Db, text: string, kind: FindKind = "all", limit = FIND_ROWS): Promise<Found[]> {
  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 6);
  if (words.length === 0) return [];
  const number = /^#?(\d{1,9})$/.exec(text.trim());
  const patterns = words.map(containing);
  const { rows } = await db.query<LinkedRecord & { updated_at: Date | string }>(
    `select ${LINKED_COLUMNS}, updated_at from console.github_items ` +
      "where (title ilike all($1::text[]) or number = $2) and ($3 = 'all' or is_pull = ($3 = 'pulls')) " +
      "order by (number = $2) desc, (state = 'open') desc, updated_at desc limit $4",
    [patterns, number ? Number(number[1]) : -1, kind, limit],
  );
  return rows.map((row) => ({ ...toLinked(row), changedAt: new Date(row.updated_at) }));
}

/** Words too common in a title to say what it is about. */
const COMMON = new Set(["about", "after", "again", "also", "back", "does", "from", "have", "into", "more", "most", "need", "needs", "over", "should", "show", "shows", "some", "than", "that", "their", "them", "then", "there", "this", "when", "where", "which", "with", "without"]);

/**
 * The open issues whose titles share the most words with a title being
 * typed: what "Looks related" shows under a new issue, so the same thing is
 * not filed twice. At least two words must match, unless the title has one.
 */
export async function related(db: Db, title: string, limit = 3): Promise<Linked[]> {
  const words = [...new Set(title.toLowerCase().match(/[a-z0-9]{4,}/g) ?? [])].filter((word) => !COMMON.has(word)).slice(0, 8);
  if (words.length === 0) return [];
  const { rows } = await db.query<LinkedRecord & { hits: string | number }>(
    `select ${LINKED_COLUMNS}, (select count(*) from unnest($1::text[]) w where title ilike w) as hits from console.github_items ` +
      "where not is_pull and state = 'open' and title ilike any($1::text[]) order by hits desc, updated_at desc limit $2",
    [words.map((word) => `%${word}%`), limit],
  );
  return rows.filter((row) => Number(row.hits) >= Math.min(2, words.length)).map(toLinked);
}
