/**
 * The Work pages, as drawn on the concept canvas (Work, Roadmap, Pulls and
 * Pull boards): the Issues, Roadmap and Pull requests places, the page for one
 * issue or pull request, and what Find found. Everything is read from the
 * console's own copy of GitHub, and every row opens inside the console.
 */

import { dayIn, wallIn } from "../day.js";
import { KINDS, PRIORITIES, TEXT_MAX, TITLE_MAX } from "../github-act.js";
import { githubUrl, REPOSITORY } from "../github.js";
import type { Session } from "../sessions.js";
import type { Stall } from "../stalls.js";
import {
  MERGED_DAYS,
  PULL_WORD,
  ROWS_ALONE,
  hrefOf,
  SECTIONS,
  STATE_WORD,
  underWay,
  type Found,
  type IssueBoard,
  type IssueChoices,
  type IssueFilter,
  type IssueRow,
  type Item,
  type Linked,
  type PullBoard,
  conflictsOf,
  type PullAt,
  type PullFacts,
  type PullRow,
  type PullState,
  type Readiness,
  type Roadmap,
  type RoadmapNode,
  type Section,
  type WorkState,
} from "../work.js";
import { checksWords as checksSaid, openPullState } from "../agent-state.js";
import { releaseWords, type NowLine } from "../issue-now.js";
import { FIX_LABEL, FIXING_WORD, fixingPhrase, type FixJob } from "../fix-jobs.js";
import type { FixView } from "../fixes.js";
import { markdown } from "./markdown.js";
import { STALLS_PATH } from "./card-pages.js";
import { ago, agoInline, count, emptyRow, escapeHtml, face, heading, icon, investigateParts, kindMark, menu, post, section, shell, status, writtenDate, type Symbol } from "./pages.js";

const STATE_SYMBOL: Record<WorkState, Symbol> = {
  in_review: "wt",
  // Held, not necessarily being worked on this minute: a still mark, never the spinner (#6950).
  in_progress: "hand",
  backlog: "idle",
  triage: "dr",
  parked: "off",
  done: "ok",
  dropped: "off",
};
const PULL_SYMBOL: Record<PullState, Symbol> = { open: "wt", draft: "dr", merged: "mg", closed: "off" };

export const symbolOf = (linked: Pick<Linked, "isPull" | "state">): Symbol =>
  linked.isPull ? PULL_SYMBOL[linked.state as PullState] : STATE_SYMBOL[linked.state as WorkState];
export const wordOf = (linked: Pick<Linked, "isPull" | "state">) => (linked.isPull ? PULL_WORD[linked.state as PullState] : STATE_WORD[linked.state as WorkState]);
const stateSymbol = (linked: Pick<Linked, "isPull" | "state">) => status(symbolOf(linked), wordOf(linked));

export const PRIORITY_WORD: Record<string, string> = { P1: "Urgent", P2: "High", P3: "Normal", P4: "Low" };

type Tab = "issues" | "roadmap" | "pulls";
/** Issues, Roadmap and Pull requests are each a place of their own in the sidebar (#6861). */
const TAB_TITLE: Record<Tab, string> = { issues: "Issues", roadmap: "Roadmap", pulls: "Pull requests" };

/**
 * Whether the signed-in person can change GitHub from the console, and why
 * not when they cannot. The server reads it from what GitHub granted the App.
 */
export interface Writing {
  can: boolean;
  why: string;
  /** Only because the console has just started and is still connecting to GitHub (github-link.ts). */
  starting?: boolean;
}

/** What went wrong with the last thing asked, said once at the top of what it was asked on. */
const problemRow = (problem: string) =>
  problem ? `<div class="grp"><div class="r" role="alert">${status("bad", "Not done")}<span class="fx">${escapeHtml(problem)}</span></div></div>` : "";

/** The one way into a new issue. Greyed, with the reason, while the console cannot write. */
const newIssueButton = (write: Writing) =>
  write.can
    ? `<a class="btn gh sm" href="/issues/new">${icon("plus")}New issue</a>`
    : `<span class="btn gh sm off" aria-disabled="true" title="${escapeHtml(write.why)}">${icon("plus")}New issue</span>`;

/** The pane's top row on Issues, Roadmap and Pull requests: the name, and the round buttons each has. */
function workHeader(current: Tab, buttons: string, readAt: Date | null, now: Date): string {
  const read = readAt ? `Copied from GitHub ${agoInline(readAt, now)}` : "Not copied from GitHub yet";
  const more = menu(
    `More for ${TAB_TITLE[current]}`,
    icon("more", "dots"),
    `<a class="mi" href="/health"><span class="fx">${escapeHtml(read)}</span><span class="fa sm">Health</span></a>` +
      `<a class="mi" href="https://github.com/${REPOSITORY}/issues/new/choose" rel="noreferrer">${icon("out")}New issue on GitHub</a>` +
      `<a class="mi" href="https://github.com/${REPOSITORY}/${current === "pulls" ? "pulls" : "issues"}" rel="noreferrer">${icon("out")}Open the tracker on GitHub</a>`,
  );
  return heading(TAB_TITLE[current], `<span class="fx"></span>${buttons}${more}`);
}

const findButton = (kind: "issues" | "pulls", label: string) =>
  `<a class="ib" href="/find?kind=${kind}" data-find="${kind}" aria-label="${label}" title="${label}">${icon("find")}</a>`;

const person = (name: string, extra = "") => `<span class="who${extra}">${face(name)}<span class="el">${escapeHtml(name)}</span></span>`;

/** Nothing copied yet: the one thing the page can say, and where to see why. */
const notCopied = () =>
  section(
    "Issues and pull requests",
    `<div class="r">${status("idle", "Not copied yet")}<span class="fx">Nothing has been copied from GitHub yet</span><a class="btn gh sm" href="/health">Open Health</a></div>`,
  );

// ── Issues ───────────────────────────────────────────────────────────────────

/** A filter's name in the address. */
type FilterKey = "priority" | "area" | "epic" | "asked" | "on" | "show";

/** The filter as the address spells it. */
function filterQuery(filter: IssueFilter): Partial<Record<FilterKey, string>> {
  return {
    ...(filter.priority ? { priority: filter.priority } : {}),
    ...(filter.area ? { area: filter.area } : {}),
    ...(filter.epic !== undefined ? { epic: String(filter.epic) } : {}),
    ...(filter.askedBy ? { asked: filter.askedBy } : {}),
    ...(filter.onIt ? { on: filter.onIt } : {}),
    ...(filter.show ? { show: filter.show } : {}),
  };
}

/** `/issues` with the current filter, one part of it changed or dropped. */
function workHref(filter: IssueFilter, change: Partial<Record<FilterKey, string | null>> = {}): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filterQuery(filter), ...change })) if (value) query.set(key, value);
  const text = query.toString();
  return escapeHtml(text ? `/issues?${text}` : "/issues");
}

/** The filter the address asks for. Anything it does not recognise is dropped, not guessed at. */
export function parseFilter(query: URLSearchParams): IssueFilter {
  const text = (key: FilterKey) => (query.get(key) ?? "").trim().slice(0, 60);
  const epic = /^\d{1,9}$/.test(text("epic")) ? Number(text("epic")) : undefined;
  const show = text("show");
  return {
    ...(/^P[1-4]$/.test(text("priority")) ? { priority: text("priority") } : {}),
    ...(text("area") ? { area: text("area") } : {}),
    ...(epic !== undefined ? { epic } : {}),
    ...(text("asked") ? { askedBy: text("asked") } : {}),
    ...(text("on") ? { onIt: text("on") } : {}),
    ...((SECTIONS as readonly string[]).includes(show) ? { show: show as Section } : show === "by_hand" ? { show: "by_hand" as const } : {}),
  };
}

function filterMenu(board: IssueBoard, filter: IssueFilter): string {
  const choice = (key: FilterKey, value: string, label: string, current: string | undefined) =>
    `<a class="chip${current === value ? " on" : ""}" href="${workHref(filter, { [key]: current === value ? null : value })}"${current === value ? ' aria-current="true"' : ""}>${escapeHtml(label)}</a>`;
  const group = (title: string, chips: string) => (chips ? `<div class="fg"><div class="lb">${title}</div><div class="chips">${chips}</div></div>` : "");
  return menu(
    "Filter issues",
    icon("filter"),
    group(
      "Priority",
      Object.entries(PRIORITY_WORD)
        .map(([value, label]) => choice("priority", value, label, filter.priority))
        .join(""),
    ) +
      group("Area", board.choices.areas.map((area) => choice("area", area, area, filter.area)).join("")) +
      group(
        "Epic",
        board.choices.epics.map((epic) => choice("epic", String(epic.number), epic.title, filter.epic === undefined ? undefined : String(filter.epic))).join(""),
      ) +
      group("Asked by", board.choices.askedBy.map((name) => choice("asked", name, name, filter.askedBy)).join("")) +
      group(
        "On it",
        choice("on", "none", "No one yet", filter.onIt) + board.choices.onIt.map((login) => choice("on", login, login, filter.onIt)).join(""),
      ),
    { wide: true },
  );
}

/** The filters in force, each a chip that takes itself off. */
function filterChips(board: IssueBoard, filter: IssueFilter): string {
  const chip = (key: FilterKey, label: string) =>
    `<a class="chip on" href="${workHref(filter, { [key]: null })}" aria-label="Remove the filter ${escapeHtml(label)}">${escapeHtml(label)}<span aria-hidden="true">&#215;</span></a>`;
  const chips =
    (filter.priority ? chip("priority", PRIORITY_WORD[filter.priority] ?? filter.priority) : "") +
    (filter.area ? chip("area", filter.area) : "") +
    (filter.epic !== undefined ? chip("epic", board.epicTitle ?? `#${filter.epic}`) : "") +
    (filter.askedBy ? chip("asked", `Asked by ${filter.askedBy}`) : "") +
    (filter.onIt ? chip("on", filter.onIt === "none" ? "No one on it" : `On it: ${filter.onIt}`) : "");
  if (!chips && !filter.show) return "";
  const back = filter.show ? `<a href="${workHref(filter, { show: null })}">All sections</a>` : "";
  const clear = chips ? `<a href="${workHref({ ...(filter.show ? { show: filter.show } : {}) })}">Clear filters</a>` : "";
  return `<div class="mid fl">${chips}<span class="fx"></span>${clear}${back}</div>`;
}

/** Who is on an issue: the person assigned, else the agent account that claimed it. */
const account = (name: string, extra = "") => `<span class="who${extra}">${face(name, true, true)}<span class="el">${escapeHtml(name)}</span></span>`;

function onItCell(issue: IssueRow): string {
  if (issue.assignees[0]) return person(issue.assignees[0], " x-on");
  return issue.claimedBy ? account(issue.claimedBy, " x-on") : `<span class="fa x-on">No one yet</span>`;
}

function issueRow(issue: IssueRow, now: Date, stalled = false): string {
  const chips =
    (issue.incident ? `<span class="chip bad">Incident</span>` : "") +
    // Held with no activity past the flag time (stalls.ts): its own page releases it.
    (stalled ? `<span class="chip">Stalled</span>` : "") +
    (issue.priority === "P1" || issue.priority === "P2" ? `<span class="chip">${PRIORITY_WORD[issue.priority]}</span>` : "") +
    (issue.byHand ? `<span class="chip">By hand</span>` : "") +
    (issue.isEpic ? `<span class="chip">Epic</span>` : "");
  return (
    `<a class="tb" href="/issues/${issue.number}">${status(STATE_SYMBOL[issue.state], STATE_WORD[issue.state])}` +
    `<span class="mono mu">#${issue.number}</span>` +
    `<span class="ttl"><span class="tt el">${escapeHtml(issue.title)}</span>${chips}</span>` +
    `<span class="${issue.epic ? "mu" : "fa"} el x-epic">${issue.epic ? escapeHtml(issue.epic.title) : "None"}</span>` +
    onItCell(issue) +
    (issue.pull ? `<span class="mono x-pr">#${issue.pull}</span>` : `<span class="fa x-pr">None</span>`) +
    person(issue.askedBy, " x-ask") +
    `<span class="fa x-when">${escapeHtml(ago(issue.changedAt, now))}</span></a>`
  );
}

const EMPTY: Record<Section, string> = {
  in_review: "Nothing is in review.",
  in_progress: "Nothing is in progress.",
  backlog: "Nothing is waiting in the backlog.",
  triage: "Nothing is waiting for triage.",
  parked: "Nothing is parked.",
};

/**
 * Issues' two views, By hand and Triage, as links with their numbers (#7076): what waits on someone's hands, or on a
 * priority, is found here, and neither has a badge in the sidebar. The one in force is marked, and pressing it again
 * goes back to every section.
 */
function viewLinks(board: IssueBoard, filter: IssueFilter): string {
  const link = (show: "by_hand" | "triage", word: string) => {
    const on = filter.show === show;
    return `<a class="chip${on ? " on" : ""}" href="${workHref(filter, { show: on ? null : show })}"${on ? ' aria-current="true"' : ""}>${word} <span class="n">${count(board.views[show])}</span></a>`;
  };
  return `<nav class="mid fl iv" aria-label="Issue views">${link("by_hand", "By hand")}${link("triage", "Triage")}</nav>`;
}

function issuesBody(board: IssueBoard, filter: IssueFilter, now: Date, stalled: ReadonlySet<number>): string {
  if (!board.copied) return notCopied();
  const hand = board.byHand;
  const byHand = hand
    ? `<section class="st"><div class="sec">By hand <span class="n">${count(hand.total)}</span>${hand.total > hand.rows.length ? `<span class="fa sm tail">The first ${ROWS_ALONE}</span>` : ""}</div>` +
      `<div class="grp">${hand.rows.length ? hand.rows.map((row) => issueRow(row, now, stalled.has(row.number))).join("") : emptyRow("Nothing waits to be done by hand.")}</div></section>`
    : "";
  const sections = board.sections
    .map(({ state, total, rows }) => {
      const more =
        total > rows.length && !filter.show
          ? `<a href="${workHref(filter, { show: state })}">Show all ${count(total)}</a>`
          : total > rows.length
            ? `<span class="fa sm tail">The first ${ROWS_ALONE}</span>`
            : "";
      const head = `<div class="sec">${STATE_WORD[state]} <span class="n">${count(total)}</span>${more}</div>`;
      // A section held back to its count (Parked, among the others) is its heading alone.
      if (rows.length === 0 && total > 0) return `<section class="st">${head}</section>`;
      return `<section class="st">${head}<div class="grp">${rows.length ? rows.map((row) => issueRow(row, now, stalled.has(row.number))).join("") : emptyRow(EMPTY[state])}</div></section>`;
    })
    .join("");
  return (
    viewLinks(board, filter) +
    filterChips(board, filter) +
    `<div class="wk stack">` +
    `<div class="tb th" aria-hidden="true"><span></span><span></span><span>Issue</span><span class="x-epic">Epic</span><span class="x-on">On it</span><span class="x-pr">Pull request</span><span class="x-ask">Asked by</span><span class="x-when">Changed</span></div>` +
    byHand +
    sections +
    `</div>`
  );
}

export function issuesPage(session: Session, board: IssueBoard, filter: IssueFilter, now: Date, write: Writing, over = "", stalled: ReadonlySet<number> = new Set()): string {
  const buttons = newIssueButton(write) + findButton("issues", "Search issues") + (board.copied ? filterMenu(board, filter) : "");
  return shell("/issues", session, over ? "New issue" : "Issues", workHeader("issues", buttons, board.readAt, now), issuesBody(board, filter, now, stalled), over);
}

// ── A new issue ──────────────────────────────────────────────────────────────

/** What the New issue form holds, as typed: kept so a refusal loses nothing. */
export interface IssueForm {
  title: string;
  text: string;
  where: string;
  priority: string;
  area: string;
  kind: string;
  epic: string;
}

/** A new issue waits in triage unless it is sent on: the backlog expects a priority, and triage is where one is given. */
export const EMPTY_FORM: IssueForm = { title: "", text: "", where: "triage", priority: "", area: "", kind: "", epic: "" };

const KIND_WORD: Record<string, string> = { bug: "Bug", enhancement: "Enhancement" };

/** One of the form's choices, drawn as a chip that opens the browser's own list. */
const pick = (name: string, label: string, current: string, options: readonly (readonly [string, string])[]) =>
  `<select class="chip pk" name="${name}" aria-label="${label}">` +
  options.map(([value, text]) => `<option value="${escapeHtml(value)}"${value === current ? " selected" : ""}>${escapeHtml(text)}</option>`).join("") +
  `</select>`;

/**
 * New issue, drawn over the issues it will join (the IssueNew board). It is
 * a page of its own, `/issues/new`, so it works without the script and a
 * refusal comes back with everything that was typed.
 */
export function newIssuePage(
  session: Session,
  board: IssueBoard,
  now: Date,
  write: Writing,
  choices: IssueChoices,
  asker: string,
  form: IssueForm = EMPTY_FORM,
  problem = "",
): string {
  const picks =
    pick("where", "Where it goes", form.where, [
      ["triage", "Triage"],
      ["backlog", "Backlog"],
    ]) +
    pick("priority", "Priority", form.priority, [["", "No priority"], ...PRIORITIES.map((value) => [value, PRIORITY_WORD[value] ?? value] as const)]) +
    pick("epic", "Epic", form.epic, [["", "No epic"], ...choices.epics.map((epic) => [String(epic.number), epic.title] as const)]) +
    pick("area", "Area", form.area, [["", "No area"], ...choices.areas.map((area) => [area, area.replace(/^area:/, "")] as const)]) +
    pick("kind", "Kind", form.kind, [["", "No kind"], ...KINDS.map((kind) => [kind, KIND_WORD[kind] ?? kind] as const)]);
  const dialog =
    `<div class="scrim" aria-hidden="true"></div>` +
    `<div class="dlg new" role="dialog" aria-modal="true" aria-labelledby="new-issue">` +
    post(
      session,
      "/issues/new",
      `<div class="hd"><h2 id="new-issue">New issue</h2><span class="fx"></span>` +
        `<a class="ib" href="/issues" aria-label="Close" title="Close" data-esc>${icon("close")}</a></div>` +
        `<div class="dbd">${problemRow(problem)}` +
        `<input class="ti" name="title" type="text" required maxlength="${TITLE_MAX}" value="${escapeHtml(form.title)}" placeholder="Title" aria-label="Title" autocomplete="off" autofocus data-related>` +
        `<textarea class="ta" name="text" rows="7" maxlength="${TEXT_MAX}" placeholder="Description" aria-label="Description">${escapeHtml(form.text)}</textarea>` +
        `<div class="picks">${picks}</div>` +
        `<div class="grp"><div class="r"><span class="mu k">Asked by</span>${person(asker, " fx")}</div>` +
        `<div class="r" id="related" hidden><span class="mu k">Looks related</span><span class="fx stack2"></span></div></div>` +
        `</div>` +
        `<div class="ft"><span class="fx sm fa">Filed on GitHub by the console</span><a class="btn gh" href="/issues">Cancel</a>` +
        `<button class="btn" type="submit">Create issue</button></div>`,
      " data-once",
    ) +
    `</div>`;
  return issuesPage(session, board, {}, now, write, dialog);
}

// ── Roadmap ──────────────────────────────────────────────────────────────────

const WEEKS = 8;
const WEEK_MS = 7 * 86_400_000;

/** The Monday that starts the week `date` is in, in the owner's time zone, as a UTC day. */
function weekStart(date: Date): number {
  const [year, month, day] = dayIn(date).split("-").map(Number) as [number, number, number];
  const utc = Date.UTC(year, month - 1, day);
  return utc - ((new Date(utc).getUTCDay() + 6) % 7) * 86_400_000;
}

/** The same moment on the owner's clock, so it sits on the week it belongs to. */
const zoned = (date: Date) => wallIn(date);

/** A whole percentage of the track, which is how the stylesheet places a bar. */
const percent = (value: number) => Math.max(0, Math.min(100, Math.round(value * 100)));

/**
 * One row's track: a bar from when the work started to when it ended (or to
 * today while it is open), filled as far as it is done. GitHub holds no
 * planned dates, so this is what happened, not a plan.
 */
function track(node: RoadmapNode, from: number, now: Date): string {
  const today = (zoned(now) - from) / (WEEKS * WEEK_MS);
  const start = (zoned(node.startedAt) - from) / (WEEKS * WEEK_MS);
  const end = node.endedAt ? (zoned(node.endedAt) - from) / (WEEKS * WEEK_MS) : today;
  const line = `<i class="today l${percent(today)}"></i>`;
  // Finished before these weeks began: nothing of it is in view.
  if (end <= 0) return `<div class="trk" aria-hidden="true">${line}</div>`;
  const left = percent(start);
  const width = Math.max(1, percent(end) - left);
  const done = node.children.length > 0 ? (node.total ? node.done / node.total : 0) : node.state === "done" ? 1 : 0;
  return `<div class="trk" aria-hidden="true"><span class="bar l${left} w${width}${start < 0 ? " cut" : ""}"><i class="w${percent(done)}"></i></span>${line}</div>`;
}

/** "12 done, 1 not planned": the closed issues under an epic, said apart because only the first is progress. */
const closedWords = (done: number, dropped: number) =>
  [done > 0 ? `${count(done)} done` : "", dropped > 0 ? `${count(dropped)} not planned` : ""].filter(Boolean).join(", ");

const progress = (node: RoadmapNode) => (node.total ? `${count(node.done)} of ${count(node.total)} done` : "Nothing under it yet");

/** How many unfinished issues an epic shows when it opens; the rest are a page away. */
const ROADMAP_CHILDREN = 15;

function epicRows(epic: RoadmapNode, from: number, now: Date): string {
  const unfinished = epic.children.filter((child) => child.state !== "done" && child.state !== "dropped");
  const done = epic.children.filter((child) => child.state === "done").length;
  const dropped = epic.children.length - unfinished.length - done;
  const child = (node: RoadmapNode) =>
    `<a class="tlr sub" href="/issues/${node.number}"><div class="nm">${status(STATE_SYMBOL[node.state], STATE_WORD[node.state])}` +
    `<span class="el">${escapeHtml(node.title)}</span>${node.children.length ? `<span class="fa sm nw">${count(node.done)} of ${count(node.total)}</span>` : ""}</div>${track(node, from, now)}</a>`;
  const rest = unfinished.length - ROADMAP_CHILDREN;
  const tail =
    rest > 0 || done > 0 || dropped > 0
      ? `<a class="tlr sub more" href="/issues/${epic.number}"><div class="nm"><span class="fa">${[rest > 0 ? `${count(rest)} more` : "", closedWords(done, dropped)]
          .filter(Boolean)
          .join(", ")}</span></div><div class="trk" aria-hidden="true"></div></a>`
      : "";
  return (
    `<details class="ep"${underWay(epic) && unfinished.length <= ROADMAP_CHILDREN ? " open" : ""}>` +
    `<summary class="tlr"><div class="nm">${icon("open", "cv")}<div class="bx"><div class="tt el">${escapeHtml(epic.title)}</div>` +
    `<div class="mt el"><a class="mono" href="/issues/${epic.number}">#${epic.number}</a> · ${progress(epic)}</div></div></div>${track(epic, from, now)}</summary>` +
    unfinished.slice(0, ROADMAP_CHILDREN).map(child).join("") +
    tail +
    `</details>`
  );
}

function roadmapBody(map: Roadmap, now: Date): string {
  if (map.epics.length === 0 && map.finished === 0) return notCopied();
  const thisWeek = weekStart(now);
  const from = thisWeek - (WEEKS - 1) * WEEK_MS;
  // "October 12", then "19" and "26": the month is named where it starts, so eight weeks fit a narrow window.
  const label = (start: number, index: number) => {
    const day = new Date(start);
    const named = index === 0 || day.getUTCMonth() !== new Date(start - WEEK_MS).getUTCMonth();
    return new Intl.DateTimeFormat("en-US", { ...(named ? { month: "long" } : {}), day: "numeric", timeZone: "UTC" }).format(day);
  };
  const weeks = Array.from({ length: WEEKS }, (_, index) => from + index * WEEK_MS)
    .map((start, index) => (start === thisWeek ? `<span class="wh">This week</span>` : `<span>${label(start, index)}</span>`))
    .join("");
  return (
    `<section class="st"><div class="sec">Epics <span class="n">${count(map.epics.length)}</span>` +
    `${map.finished ? `<span class="fa sm tail">${count(map.finished)} finished</span>` : ""}</div>` +
    `<div class="grp rm"><div class="tlh"><span class="nm">Epic</span><div class="wks">${weeks}</div></div>` +
    (map.epics.length ? map.epics.map((epic) => epicRows(epic, from, now)).join("") : emptyRow("No epic is open.")) +
    `</div></section>`
  );
}

export function roadmapPage(session: Session, map: Roadmap, readAt: Date | null, now: Date): string {
  return shell("/roadmap", session, "Roadmap", workHeader("roadmap", findButton("issues", "Search issues"), readAt, now), roadmapBody(map, now));
}

// ── Pull requests ────────────────────────────────────────────────────────────

/** A pull request's way to a merge as a status symbol: what it is, and the first reason when it is not ready. */
const READY_WORD: Record<Readiness["state"], string> = { ready: "Ready to merge", queued: "In the merge queue", not_ready: "Not ready" };
const readySymbol = (ready: Readiness) =>
  ready.state === "ready"
    ? status("ok", READY_WORD.ready)
    : ready.state === "queued"
      ? status("wt", READY_WORD.queued)
      : status(ready.stopped ? "bad" : "wt", `Not ready: ${ready.reasons[0] ?? ""}`);

/** The check runs on its newest commit, in a few words, for the list; its page says the same in a row of its own. */
function checksWords(facts: PullFacts | null): { words: string; tone: "" | "bad" | "fa" } {
  const checks = facts?.checks;
  if (!checks) return { words: facts ? "Not read" : "", tone: "fa" };
  if (checks.failed > 0) return { words: `${count(checks.failed)} of ${count(checks.total)} failed`, tone: "bad" };
  if (checks.running > 0) return { words: `${count(checks.passed)} of ${count(checks.total)}, running`, tone: "" };
  if (checks.total === 0) return { words: "Not started", tone: "fa" };
  return { words: `${count(checks.passed)} of ${count(checks.total)}`, tone: "" };
}

const REVIEW_WORD: Record<NonNullable<PullFacts["review"]>, string> = { approved: "Approved", changes_requested: "Changes asked for", none: "None yet" };

/** Lines added and removed, the way a diff writes them. */
const changes = (facts: PullFacts) => `<span class="add">+${count(facts.additions)}</span> <span class="del">\u2212${count(facts.deletions)}</span>`;

/** The fix views of a page's pull requests (fixes.ts `fixViews`): only the ones that draw something. */
export type Fixes = ReadonlyMap<number, NonNullable<FixView>>;

/** "Fix conflicts", "Fix CI" or both (#7052): one press starts the agent, and the page it was pressed on is where it lands. */
const fixForm = (session: Session, number: number, job: FixJob, back: string) =>
  post(session, `/pulls/${number}/fix`, `<input type="hidden" name="back" value="${escapeHtml(back)}"><button class="btn gh sm" type="submit">${FIX_LABEL[job]}</button>`, " data-once");

/** What a fix view says in place of the conflict or the failed checks: the work under way, or who is on it. */
const fixWords = (fix: NonNullable<FixView>) => (fix.kind === "fixing" ? FIXING_WORD[fix.job] : fix.kind === "on" ? fix.words : "");

function pullRow(pull: PullRow, now: Date, session: Session | null = null, fix: NonNullable<FixView> | null = null): string {
  const facts = pull.facts;
  const open = pull.state === "open" || pull.state === "draft";
  const checks = open ? checksWords(facts) : { words: "", tone: "" };
  // The Review column is the board's: what stands between it and a merge on the review side, a conflict included,
  // so the title keeps its width. Auto-merge is on its page only: agents here turn it on for nearly every pull request.
  const conflicts = open && facts !== null && conflictsOf(facts);
  const busy = fix && fix.kind !== "fix" ? fixWords(fix) : null;
  // A fix under way, or another agent on it (#7052), takes the place of the conflict or the failed checks: one symbol, and the words of
  // what is happening. Changes asked for still leads, since it waits on a person whatever the agent does.
  const review = !open
    ? { words: "", tone: "" }
    : facts?.review === "changes_requested"
      ? { words: REVIEW_WORD.changes_requested, tone: " bad" }
      : busy
        ? { words: escapeHtml(busy), tone: "" }
        : conflicts
        ? { words: `Conflicts with ${escapeHtml(facts?.baseRef ?? "main")}`, tone: " bad" }
        : facts?.review === "approved"
          ? { words: REVIEW_WORD.approved, tone: "" }
          : { words: facts ? (facts.review ? REVIEW_WORD.none : "Not read") : "", tone: " fa" };
  // A narrow screen drops the columns, so the reason goes under the title there.
  const notReady = pull.ready?.state === "not_ready" ? pull.ready.reasons : [];
  const reasons = busy ? [busy, ...notReady.filter((reason) => reason === REVIEW_WORD.changes_requested)] : notReady;
  const why = reasons[0] ? `<span class="why fa sm el">${escapeHtml(reasons.join(". "))}</span>` : "";
  const symbol = fix?.kind === "fixing" ? status("run", busy ?? "") : pull.ready ? readySymbol(pull.ready) : status(PULL_SYMBOL[pull.state], PULL_WORD[pull.state]);
  const row =
    `<a class="tb" href="/pulls/${pull.number}">${symbol}` +
    `<span class="mono mu">#${pull.number}</span>` +
    `<span class="ttl"><span class="tt el">${escapeHtml(pull.title)}</span>${why}</span>` +
    person(pull.author, " x-on") +
    `<span class="x-ck num el${checks.tone ? ` ${checks.tone}` : ""}">${escapeHtml(checks.words)}</span>` +
    `<span class="x-rv el${review.tone}">${review.words}</span>` +
    `<span class="x-ch mono">${facts ? changes(facts) : ""}</span>` +
    person(pull.askedBy, " x-ask") +
    `<span class="fa x-when">${escapeHtml(ago(pull.mergedAt ?? pull.changedAt, now))}</span></a>`;
  // The button can't sit inside the row's link, so a row with one is the link and the button side by side (styles.ts `.tbx`).
  return fix?.kind === "fix" && session ? `<div class="tbx">${row}<div class="ra">${fixForm(session, pull.number, fix.job, "/pulls")}</div></div>` : row;
}

function pullsBody(board: PullBoard, now: Date, session: Session, fixes: Fixes): string {
  if (!board.copied) return notCopied();
  const group = (title: string, pulls: PullRow[], total: number, empty: string) =>
    `<section class="st"><div class="sec">${title} <span class="n">${count(total)}</span>${total > pulls.length ? `<span class="fa sm tail">The newest ${pulls.length}</span>` : ""}</div>` +
    `<div class="grp">${pulls.length ? pulls.map((pull) => pullRow(pull, now, session, fixes.get(pull.number) ?? null)).join("") : emptyRow(empty)}</div></section>`;
  const of = (state: Readiness["state"]) => board.open.filter((pull) => pull.ready?.state === state);
  const [ready, queued, notReady] = [of("ready"), of("queued"), of("not_ready")];
  return (
    `<div class="pl stack">` +
    `<div class="tb th" aria-hidden="true"><span></span><span></span><span>Pull request</span><span class="x-on">Opened by</span><span class="x-ck">Checks</span><span class="x-rv">Review</span><span class="x-ch">Changes</span><span class="x-ask">Asked by</span><span class="x-when">Changed</span></div>` +
    group(READY_WORD.ready, ready, ready.length, board.open.length ? "None is ready to merge." : "No pull request is open.") +
    (queued.length ? group(READY_WORD.queued, queued, queued.length, "") : "") +
    (notReady.length ? group(READY_WORD.not_ready, notReady, notReady.length, "") : "") +
    (board.drafts.length ? group("Drafts", board.drafts, board.drafts.length, "") : "") +
    group(`Merged in the last ${MERGED_DAYS} days`, board.merged, board.mergedTotal, "Nothing was merged this week.") +
    `</div>`
  );
}

export function pullsPage(session: Session, board: PullBoard, now: Date, fixes: Fixes = new Map()): string {
  return shell("/pulls", session, "Pull requests", workHeader("pulls", findButton("pulls", "Search pull requests"), board.readAt, now), pullsBody(board, now, session, fixes));
}

// ── One issue or pull request ────────────────────────────────────────────────

export interface Comment {
  author: string;
  body: string;
  at: Date;
}

/** An item's comments, or why there are none to show. */
export type Comments = { comments: Comment[]; more: boolean } | { problem: string } | { loading: true };

const linkedRow = (linked: Linked) =>
  `<a class="r d" href="${hrefOf(linked)}">${stateSymbol(linked)}<span class="fx el">${escapeHtml(linked.title)}</span><span class="mono mu">#${linked.number}</span></a>`;

/** What the item page is told about writing: who may, and a comment typed but not posted. What went wrong last is the frame's notice line (notice.ts). */
interface ItemActs {
  session: Session;
  write: Writing;
  draft?: string;
  /** The issue's one Agents section, already drawn (start-pages.ts `issueAgents`). */
  agents?: string;
  /** The notes agents left on it (agent-view-pages.ts), already drawn. */
  notes?: string;
  /** What the stalled-claim rule holds of it (stalls.ts): flagged, or released. */
  stall?: Stall | null;
  /** What is happening on it now (issue-now.ts), drawn first under the title. */
  now?: NowLine | null;
  /** A start held back because an agent is live on it: what to say, and the form's fields to send again with `again`. */
  confirm?: Confirm | null;
  /** The fix views of its pull requests, or of itself for a pull request (#7052). */
  fixes?: Fixes;
}

/** A start the page asks about first (#6950): who is live on it, and the start as it was asked for. */
export interface Confirm {
  words: string;
  fields: Readonly<Record<string, string>>;
}

function commentsSection(item: Item, comments: Comments | null, now: Date, acts: ItemActs): string {
  const form = acts.write.can
    ? post(
        acts.session,
        `${hrefOf(item)}/comment`,
        `<textarea class="ta" name="text" rows="3" data-send-keys required maxlength="${TEXT_MAX}" placeholder="Comment" aria-label="Comment">${escapeHtml(acts.draft ?? "")}</textarea>` +
          `<div class="mid"><span class="fx"></span><button class="btn sm" type="submit">Comment</button></div>`,
        ' class="cmf" data-once',
      )
    : "";
  if (item.comments === 0) return form ? `<section class="st" id="comments"><div class="sec">Comments</div><div class="grp">${form}</div></section>` : "";
  const rows =
    comments === null
      ? emptyRow("The console is not connected to GitHub, so comments are not shown.")
      : "loading" in comments
        ? emptyRow("Loading comments.")
        : "problem" in comments
          ? emptyRow(`Comments could not be read just now: ${comments.problem}`)
        : comments.comments
            .map(
              (comment) =>
                `<article class="cm">${face(comment.author, false)}<div class="bx"><div class="by"><span class="tt">${escapeHtml(comment.author)}</span>` +
                `<span class="fa sm" title="${escapeHtml(writtenDate(comment.at))}">${escapeHtml(ago(comment.at, now))}</span></div>` +
                `<div class="md">${markdown(comment.body)}</div></div></article>`,
            )
            .join("") + (comments.more ? emptyRow("Later comments are not shown here.") : "");
  return `<section class="st" id="comments"><div class="sec">Comments <span class="n">${item.comments}</span></div><div class="grp">${rows}${form}</div></section>`;
}

/** The states an issue can be changed in: the open ones, which are the board's sections. */
const isOpen = (state: Item["state"]): boolean => (SECTIONS as readonly string[]).includes(state);

/** An issue's priority as a chip that opens the four it can have. */
function priorityMenu(item: Item, session: Session): string {
  const choice = (value: string, word: string) =>
    `<button class="mi${(item.priority ?? "none") === value ? " on" : ""}" type="submit" name="priority" value="${value}">${word}</button>`;
  return (
    `<details class="menu pkm"><summary class="chip" aria-label="Priority: ${item.priority ? (PRIORITY_WORD[item.priority] ?? item.priority) : "none"}. Change it">` +
    `${item.priority ? (PRIORITY_WORD[item.priority] ?? item.priority) : "None"}${icon("open", "cv")}</summary><div class="pop">` +
    post(session, `${hrefOf(item)}/priority`, // Only an issue still in triage can go without one.
      PRIORITIES.map((value) => choice(value, PRIORITY_WORD[value] ?? value)).join("") + (item.state === "triage" ? choice("none", "None") : "")) +
    `</div></details>`
  );
}

/**
 * An open pull request's way to a merge, as on the Pull board: one row each
 * for its checks, its review, its base branch and the merge queue, under the
 * one thing they add up to. Merging itself stays on GitHub.
 */
function mergeSection(item: Item, now: Date, acts: ItemActs): string {
  const facts = item.facts;
  const row = (symbol: string, name: string, words: string, control = "") =>
    `<div class="r d${control ? " ac" : ""}">${symbol}<div class="bx"><div class="tt">${name}</div><div class="mt">${words}</div></div>${control ? `<div class="ra">${control}</div>` : ""}</div>`;
  if (!facts) return section("Merging", row(status("idle", "Not read yet"), "Not read from GitHub yet", "Its checks and review are read within a few minutes of a change."));
  const base = escapeHtml(facts.baseRef ?? "main");
  const checks = facts.checks;
  // "Fix conflicts" / "Fix CI" (#7052) sits on the row of what it fixes: the conflict's when there is one, else the checks'.
  const fix = acts.fixes?.get(item.number) ?? null;
  const fixOn: "base" | "checks" | null = fix ? (fix.job === "fix_ci" ? "checks" : "base") : null;
  const control = fix?.kind === "fix" ? fixForm(acts.session, item.number, fix.job, hrefOf(item)) : "";
  const busy = fix && fix.kind !== "fix" ? fixWords(fix) : "";
  const busySymbol = fix?.kind === "fixing" ? status("run", busy) : null;
  const failed = checks && checks.failed > 0 ? `: ${escapeHtml(checks.failedNames.join(", "))}${checks.failed > checks.failedNames.length ? " and more" : ""}` : "";
  const checksRow = !checks
    ? row(status("idle", "Not read"), "Checks", "Not read")
    : checks.failed > 0
      ? row(fixOn === "checks" && busySymbol ? busySymbol : status("bad", "Failed"), "Checks", `${count(checks.failed)} of ${count(checks.total)} failed${failed}${fixOn === "checks" && busy ? `. ${escapeHtml(busy)}` : ""}`, fixOn === "checks" ? control : "")
      : checks.running > 0
        ? row(status("run", "Running"), "Checks", `${count(checks.passed)} of ${count(checks.total)} passed, the rest running`)
        : checks.total === 0
          ? row(status("idle", "Not started"), "Checks", "Not started")
          : row(status("ok", "Passed"), "Checks", `${count(checks.passed)} of ${count(checks.total)} passed`);
  const reviewRow =
    facts.review === "approved"
      ? row(status("ok", "Approved"), "Review", "Approved")
      : facts.review === "changes_requested"
        ? row(status("bad", "Changes asked for"), "Review", "Changes asked for")
        : row(status("idle", facts.review ? "None yet" : "Not read"), "Review", facts.review ? "None yet" : "Not read");
  const conflicts = conflictsOf(facts);
  const baseRow = conflicts
    ? row(fixOn === "base" && busySymbol ? busySymbol : status("bad", "Conflict"), `Into ${base}`, `Conflicts with ${base}${fixOn === "base" && busy ? `. ${escapeHtml(busy)}` : ""}`, fixOn === "base" ? control : "")
    : facts.mergeable === null
      ? row(status("idle", "Not known yet"), `Into ${base}`, "GitHub has not said whether it conflicts")
      : row(status(facts.mergeableState === "behind" ? "wt" : "ok", "No conflict"), `Into ${base}`, facts.mergeableState === "behind" ? `No conflict, behind ${base}` : "No conflict");
  const byItself = facts.autoMerge ? "GitHub merges it once it may" : "";
  const queueRow =
    facts.inQueue === null
      ? row(status("idle", "Not read"), "Merge queue", "Not read")
      : facts.inQueue
        ? row(status("wt", "In the queue"), "Merge queue", "In the queue")
        : row(status("idle", "Not in the queue"), "Merge queue", byItself || "Not in the queue");
  const title = item.ready ? READY_WORD[item.ready.state] : "Draft";
  const read = `<div class="r d"><span class="fa sm">Read from GitHub ${escapeHtml(agoInline(facts.readAt, now))}</span></div>`;
  return section(title, checksRow + reviewRow + baseRow + queueRow + read);
}

/** One pull request's state as the facts, in a few words: "#6871 · open · checks passing · in the merge queue". */
function pullFactsWords(pull: PullAt, now: Date): string {
  if (pull.state === "merged") return `#${pull.number} · merged${pull.mergedAt ? `, ${agoInline(pull.mergedAt, now)}` : ""}`;
  if (pull.state === "closed") return `#${pull.number} · closed without merging`;
  const facts = pull.facts;
  const parts = [`#${pull.number}`, pull.state === "draft" ? "draft" : "open", checksSaid(pull)];
  if (facts && conflictsOf(facts)) parts.push(`conflicts with ${facts.baseRef ?? "main"}`);
  if (facts?.review === "changes_requested") parts.push("changes asked for");
  if (facts?.inQueue) parts.push("in the merge queue");
  else if (pull.state === "open" && openPullState(pull).who === "owner") parts.push("ready to merge");
  return parts.join(" · ");
}

/**
 * An issue's pull requests, at the top of its page (#6875 item 2): one row
 * each, one state symbol and the facts, opening the pull request on GitHub.
 * Without one, an issue in review says so as a warning, and one in progress
 * says there is none yet. A merged pull request that did not close its
 * issue says so, with a way to close it.
 */
function pullStrip(item: Item, now: Date, acts: ItemActs): string {
  if (item.isPull) return "";
  const open = isOpen(item.state);
  const rows = item.pulls.map((pull) => {
    const href = githubUrl(pull.number, true);
    if (pull.state === "merged" && open) {
      const close =
        acts.write.can && item.pulls.length === 1
          ? post(acts.session, `${hrefOf(item)}/close`, `<button class="btn gh sm" type="submit" name="reason" value="completed">Close issue</button>`)
          : "";
      return (
        `<div class="r${close ? " ac" : ""}">${status("wt", "Merged, issue still open")}<a class="bx el" href="${href}" rel="noreferrer">#${pull.number} merged, issue still open</a>` +
        `${close ? `<div class="ra">${close}</div>` : ""}</div>`
      );
    }
    const fix = acts.fixes?.get(pull.number) ?? null;
    const busy = fix && fix.kind !== "fix" ? fixWords(fix) : "";
    const symbol: Symbol = pull.state === "merged" ? "mg" : pull.state === "closed" ? "off" : fix?.kind === "fixing" ? "run" : openPullState(pull).symbol;
    const words = pullFactsWords(pull, now) + (fix?.kind === "fixing" ? ` · ${fixingPhrase(fix.job)}` : busy ? ` · ${busy}` : "");
    // With "Fix conflicts" or "Fix CI" (#7052), the row is the link and the button side by side, as for a merged pull request's Close.
    if (fix?.kind === "fix")
      return (
        `<div class="r ac">${status(symbol, words)}<a class="bx el" href="${href}" rel="noreferrer">${escapeHtml(words)}</a>` +
        `<div class="ra">${fixForm(acts.session, pull.number, fix.job, hrefOf(item))}</div></div>`
      );
    return `<a class="r" href="${href}" rel="noreferrer">${status(symbol, words)}<span class="fx">${escapeHtml(words)}</span>${icon("out", "cv")}</a>`;
  });
  if (rows.length === 0) {
    if (item.state === "in_review") rows.push(`<div class="r">${status("wt", "In review, no pull request linked")}<span class="fx">In review, no pull request linked</span></div>`);
    else if (item.state === "in_progress") rows.push(`<div class="r">${status("idle", "No pull request yet")}<span class="fx mu">No pull request yet</span></div>`);
    else return "";
  }
  return section(item.pulls.length > 1 ? "Pull requests" : "Pull request", rows.join(""), item.pulls.length > 1 ? { count: item.pulls.length } : {});
}

function itemBody(item: Item, comments: Comments | null, now: Date, acts: ItemActs): string {
  const editable = acts.write.can && !item.isPull && isOpen(item.state);
  const closed = item.closedAt ? `, ${item.state === "merged" ? "merged" : "closed"} ${agoInline(item.closedAt, now)}` : "";
  const byline =
    `<div class="mid by1">${face(item.author)}<span class="wh">${escapeHtml(item.author)}</span>` +
    `<span class="el">opened this${item.askedByAuthor ? "" : ` for ${escapeHtml(item.askedBy)}`}, ${escapeHtml(agoInline(item.createdAt, now))}${escapeHtml(closed)}</span></div>`;
  const description = `<section class="st"><div class="sec">${item.isPull ? "Summary" : "Description"}</div><div class="grp pad md">${
    item.body?.trim() ? markdown(item.body) : `<p class="mu">Nothing was written.</p>`
  }</div></section>`;

  const unfinished = item.children.filter((child) => child.state !== "done" && child.state !== "dropped");
  const finished = item.children.filter((child) => child.state === "done" || child.state === "dropped");
  const done = item.children.filter((child) => child.state === "done").length;
  const planned = item.children.filter((child) => child.state !== "dropped").length;
  const children = item.children.length
    ? `<section class="st"><div class="sec">Issues under it <span class="n">${count(done)} of ${count(planned)} done</span></div><div class="grp">` +
      (unfinished.length ? unfinished.map(linkedRow).join("") : emptyRow("Everything under it is finished.")) +
      (finished.length ? `<details class="fin"><summary class="r d"><span class="fx mu">${closedWords(done, finished.length - done)}</span>${icon("open", "cv")}</summary>${finished.map(linkedRow).join("")}</details>` : "") +
      `</div></section>`
    : "";

  // Out of triage is the one move an issue waiting there is waiting for. The backlog expects a priority, so it is greyed until there is one.
  const toBacklog =
    editable && item.state === "triage"
      ? item.priority
        ? post(acts.session, `${hrefOf(item)}/backlog`, `<button class="btn gh sm" type="submit">Move to Backlog</button>`)
        : `<span class="btn gh sm off" aria-disabled="true" title="Give it a priority first">Move to Backlog</span>`
      : "";
  // A flagged claim is what is true, so Stalled leads, and the board's label is a small fact under it (#6950).
  const stalled = acts.stall && !acts.stall.releasedAt ? acts.stall : null;
  const board = `On the board: ${wordOf(item)}, changed ${escapeHtml(agoInline(item.changedAt, now))}`;
  const state = stalled
    ? stallRow(stalled, now, acts) + `<div class="r d${toBacklog ? " ac" : ""}"><span class="fx fa sm">${board}</span>${toBacklog ? `<div class="ra">${toBacklog}</div>` : ""}</div>`
    : `<div class="r${toBacklog ? " ac" : ""}">${stateSymbol(item)}<span class="fx">${board}</span>${toBacklog ? `<div class="ra">${toBacklog}</div>` : ""}</div>` +
      stallRow(acts.stall ?? null, now, acts);
  const merge = item.isPull && (item.state === "open" || item.state === "draft") ? mergeSection(item, now, acts) : "";
  const linked = item.isPull
    ? section("Closes", item.linked.length ? item.linked.map(linkedRow).join("") : emptyRow("It names no issue."))
    : section("Pull requests", item.linked.length ? item.linked.map(linkedRow).join("") : emptyRow("None yet."), item.linked.length ? { count: item.linked.length } : {});

  // A state label and a `claimed:` label are already said by the symbol and by "On it".
  const labels = item.labels.filter((label) => !["triage", "in-progress", "in-review", "parked", "human"].includes(label) && !label.startsWith("claimed:"));
  const on = item.assignees.length ? item.assignees.map((login) => person(login)).join("") : item.claimedBy ? account(item.claimedBy) : "";
  const facts =
    (item.epic ? `<dt>Epic</dt><dd><a class="lk2 el" href="${hrefOf(item.epic)}">${escapeHtml(item.epic.title)}</a></dd>` : "") +
    (editable
      ? `<dt>Priority</dt><dd>${priorityMenu(item, acts.session)}</dd>`
      : item.priority
        ? `<dt>Priority</dt><dd>${PRIORITY_WORD[item.priority] ?? item.priority}</dd>`
        : "") +
    `<dt>Asked by</dt><dd>${person(item.askedBy)}</dd>` +
    (item.isPull ? "" : `<dt>On it</dt><dd>${on || `<span class="fa">No one yet</span>`}</dd>`) +
    (item.facts?.headRef ? `<dt>Branch</dt><dd><span class="mono el" title="${escapeHtml(item.facts.headRef)}">${escapeHtml(item.facts.headRef)}</span></dd>` : "") +
    (item.facts
      ? `<dt>Changes</dt><dd><span class="mono">${changes(item.facts)}</span><span class="fa">in ${count(item.facts.files)} ${item.facts.files === 1 ? "file" : "files"}</span></dd>`
      : "") +
    `<dt>Opened</dt><dd>${escapeHtml(writtenDate(item.createdAt))}</dd>` +
    (item.closedAt ? `<dt>${item.state === "merged" ? "Merged" : "Closed"}</dt><dd>${escapeHtml(writtenDate(item.closedAt))}</dd>` : "") +
    (item.byHand ? `<dt>Done by</dt><dd>A person, by hand</dd>` : "") +
    (labels.length ? `<dt>Labels</dt><dd class="chips">${labels.map((label) => `<span class="chip">${escapeHtml(label)}</span>`).join("")}</dd>` : "");

  return (
    confirmRow(item, acts) +
    nowRow(item, acts, toBacklog) +
    // An epic is its issues first; what was written about it comes after.
    `<div class="g21"><div class="stack">${pullStrip(item, now, acts)}${byline}${children}${description}${acts.notes ?? ""}${commentsSection(item, comments, now, acts)}</div>` +
    `<div class="stack">${section("State", state)}${merge}${acts.agents ?? ""}${linked}` +
    `<section class="st"><div class="sec">Details</div><div class="grp pad"><dl class="kv">${facts}</dl></div></section></div></div>`
  );
}

/** Said where the release time is said (the State block); made in issue-now.ts with the Now line. */
export { releaseWords };

/** Who acts next, said after the Now line's sentence. */
const WHO_NEXT = { agent: "Its agent acts next", person: "A person acts next", owner: "The owner acts next" } as const;

/**
 * What is happening on it now, and who acts next (#6950): the first thing
 * under the title, on a phone too, where the side column falls under the
 * comments. One symbol, one sentence, and the one control where a person can act.
 */
function nowRow(item: Item, acts: ItemActs, toBacklog: string): string {
  const now = acts.now;
  if (!now || item.isPull) return "";
  const action = now.action;
  const control = !action
    ? ""
    : action.kind === "card"
      ? `<a class="btn sm" href="${escapeHtml(action.href ?? "/inbox")}">Answer plan ${action.plan}</a>`
      : action.kind === "stall"
        ? releaseButton(item.number, acts.session) + `<a class="btn gh sm" href="#agents">Start another agent</a>`
        : action.kind === "start"
          ? `<a class="btn gh sm" href="#agents">Start an agent</a>`
          : action.kind === "investigate"
            ? investigateParts({ kind: "investigate" }, acts.session, item.number, hrefOf(item), "").action
            : toBacklog;
  return (
    `<div class="grp now"><div class="r${control ? " ac" : ""}" role="status">${status(now.symbol, now.words, now.until ?? null)}` +
    `<span class="fx"><span class="tt">${escapeHtml(now.words)}</span>${now.who ? ` <span class="fa sm nw">${WHO_NEXT[now.who]}</span>` : ""}</span>` +
    `${control ? `<div class="ra">${control}</div>` : ""}</div></div>`
  );
}

/** A start held back because an agent is live on it: who, and a deliberate second press (#6950). Built into the page, with no script. */
function confirmRow(item: Item, acts: ItemActs): string {
  const confirm = acts.confirm;
  if (!confirm) return "";
  const hidden = Object.entries(confirm.fields)
    .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`)
    .join("");
  return (
    `<div class="grp ask"><div class="r ac" role="alert">${status("wt", "Asks first")}<span class="fx">${escapeHtml(confirm.words)}. Start another?</span>` +
    `<div class="ra"><a class="btn gh sm" href="${hrefOf(item)}">Cancel</a>` +
    post(acts.session, `${hrefOf(item)}/start`, `${hidden}<input type="hidden" name="again" value="1"><button class="btn sm" type="submit">Start another</button>`, " data-once") +
    `</div></div></div>`
  );
}

/**
 * "Release it" on a stalled claim (stalls.ts): anyone signed in gives it back to the board now. It sits on the issue's
 * own page since the Inbox stopped listing stalls (#7076); the address is the one the Inbox's rows posted to (card-http.ts).
 */
const releaseButton = (number: number, session: Session) =>
  post(session, `${STALLS_PATH}/${number}/release`, `<button class="btn gh sm" type="submit" aria-label="Release #${number}">Release it</button>`, " data-once");

/**
 * The issue's stall, under its state: flagged and since when, or released and when. A flagged one carries "Release it"
 * here unless the Now line above already does: that line leads with an open pull request or a live agent instead.
 */
function stallRow(stall: Stall | null, now: Date, acts: ItemActs): string {
  if (!stall) return "";
  if (stall.releasedAt)
    return `<div class="r">${status("idle", "Released")}<div class="bx"><div class="tt">Released ${escapeHtml(agoInline(stall.releasedAt, now))}</div><div class="mt">Nobody had worked on it for the release time, so it went back on the board.</div></div></div>`;
  const press = acts.now?.action?.kind === "stall" ? "" : releaseButton(stall.number, acts.session);
  return (
    `<div class="r${press ? " ac" : ""}">${status("wt", "Stalled")}<div class="bx"><div class="tt">Stalled since ${escapeHtml(agoInline(stall.stalledSince, now))}</div>` +
    `<div class="mt">No activity since ${escapeHtml(agoInline(stall.lastActivityAt, now))}${stall.lastBy ? `, last was ${escapeHtml(stall.lastBy)}` : ""}. ${releaseWords(stall, now)}.</div></div>` +
    `${press ? `<div class="ra">${press}</div>` : ""}</div>`
  );
}

export function itemPage(
  session: Session,
  item: Item,
  comments: Comments | null,
  now: Date,
  write: Writing,
  said: { draft?: string; agents?: string; notes?: string; stall?: Stall | null; now?: NowLine | null; confirm?: Confirm | null; fixes?: Fixes } = {},
): string {
  const acts: ItemActs = { session, write, ...said };
  const back = item.isPull ? { href: "/pulls", label: "Back to pull requests" } : { href: "/issues", label: "Back to issues" };
  // Closing is rare, so it lives in the menu and not on the page.
  const ending =
    !write.can || item.isPull
      ? ""
      : isOpen(item.state)
        ? post(
            session,
            `${hrefOf(item)}/close`,
            `<button class="mi" type="submit" name="reason" value="completed">Close as done</button>` +
              `<button class="mi" type="submit" name="reason" value="not_planned">Close as not planned</button>`,
          )
        : post(session, `${hrefOf(item)}/reopen`, `<button class="mi" type="submit">Open it again</button>`);
  const more = menu(
    `More for this ${item.isPull ? "pull request" : "issue"}`,
    icon("more", "dots"),
    ending + `<a class="mi" href="${githubUrl(item.number, item.isPull)}" rel="noreferrer">${icon("out")}Open on GitHub</a>`,
  );
  const header =
    `<a class="ib bk" href="${back.href}" aria-label="${back.label}" title="${back.label}">${icon("back")}</a>` +
    // What the page is, first: one kind mark, with its number.
    (item.isPull ? kindMark("pulls", "Pull request", item.number) : item.children.length ? kindMark("roadmap", "Epic", item.number) : kindMark("issues", "Issue", item.number)) +
    `<h1 class="two" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</h1><span class="fx"></span>${more}`;
  return shell(item.isPull ? "/pulls" : "/issues", session, `#${item.number} ${item.title}`, header, itemBody(item, comments, now, acts));
}

// ── Find, without the script ─────────────────────────────────────────────────

export function findPage(session: Session, text: string, found: readonly Found[], now: Date): string {
  const rows = found
    .map(
      (result) =>
        `<a class="r" href="${hrefOf(result)}">${stateSymbol(result)}<div class="bx"><div class="tt el">${escapeHtml(result.title)}</div>` +
        `<div class="mt el"><span class="mono">#${result.number}</span> · ${wordOf(result)} · ${result.isPull ? "Pull request" : "Issue"}</div></div>` +
        `<span class="fa sm">${escapeHtml(ago(result.changedAt, now))}</span></a>`,
    )
    .join("");
  const form =
    `<form class="fld big" method="get" action="/find" role="search">${icon("find")}` +
    `<input name="q" type="search" value="${escapeHtml(text)}" placeholder="Find an issue or a pull request" aria-label="Find" autocomplete="off"></form>`;
  const results = text.trim() ? section("Found", rows || emptyRow("Nothing matches."), { count: found.length }) : "";
  return shell("/find", session, "Find", heading("Find"), form + results);
}
