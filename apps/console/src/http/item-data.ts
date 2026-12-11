/**
 * What the React page of one issue or pull request reads (#7400,
 * web/pages/item.tsx), its comments, and New issue's choices
 * (web/pages/new-issue.tsx). Every word the page shows is made here from the
 * console's own copy of GitHub and the rules that already say it (issue-now.ts,
 * facts.ts, fixes.ts, plan-standing.ts), so no state word is typed in the browser.
 */

import { madeBy, rowsOf, type Note, type WorkingAgent } from "../agent-talk.js";
import {
  blockersRest,
  checksWords,
  conflictsOf,
  FIX_LABEL,
  fixingPhrase,
  LIVE_MINUTES,
  notPickingUp,
  openPullState,
  queueRowLine,
  queueRowWords,
  START_WORD,
  startsHeld,
  symbolOf,
  wordOf,
  type FixJob,
  type Symbol,
} from "../facts.js";
import { fixSymbol, fixWords, type FixView } from "../fixes.js";
import { warningSentence, type WarningLine } from "../gaps.js";
import { KINDS, PRIORITIES, TEXT_MAX, TITLE_MAX } from "../github-act.js";
import { githubUrl } from "../github.js";
import { releaseWords, type NowLine } from "../issue-now.js";
import { standingWords } from "../plan-standing.js";
import { kindTitle, rowAsker, type QueueRow } from "../queue.js";
import type { Stall } from "../stalls.js";
import { failureWords, type Account, type Plan, type StartRow } from "../starts.js";
import { hrefOf, SECTIONS, STATE_LABELS, type IssueChoices, type Item, type Linked, type PullAt, type PullFacts, type Readiness } from "../work.js";
import {
  ACCOUNTS_PATH,
  accountAnchor,
  issuesHref,
  WORK_PATH,
  type CommentsData,
  type ItemData,
  type ItemDetail,
  type ItemFix,
  type ItemMark,
  type ItemNote,
  type ItemPress,
  type ItemRow,
  type NewIssueData,
  type StartChoice,
  type StartControl,
} from "../../web/routes.js";
import { NOTE_WORD, rowHref } from "./agents-data.js";
import { PRIORITY_WORD } from "./issues-data.js";
import { markdown } from "./markdown.js";
import { ago, agoInline, startLead, writtenDate } from "./pages.js";
import { START_KIND_WORD, startState } from "./start-words.js";
import { count } from "./text.js";
import { chipOf } from "./work-data.js";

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

export interface Comment {
  author: string;
  body: string;
  at: Date;
}

/** An item's comments, or why there are none to show. */
export type Comments = { comments: Comment[]; more: boolean } | { problem: string };

/** The fix views of a page's pull requests (fixes.ts `fixViews`): only the ones that draw something. */
export type Fixes = ReadonlyMap<number, NonNullable<FixView>>;

/** A pull request's way to a merge, as its own page's merge section names it. */
export const READY_WORD: Record<Readiness["state"], string> = { ready: "Ready to merge", queued: "In the merge queue", not_ready: "Not ready" };

/** Labels left off an issue's Labels row: the state labels (the symbol says the state), `parked` and `human`. A `claimed:` label is said by "On it". */
const HIDDEN_LABELS: ReadonlySet<string> = new Set([...STATE_LABELS, "parked", "human"]);

/** Who acts next, said after the Now line's sentence. */
const WHO_NEXT = { agent: "Its agent acts next", person: "A person acts next", owner: "The owner acts next" } as const;

const mark = (symbol: Symbol, word: string): ItemMark => ({ symbol, word });

/** A row: everything left out is none. */
const row = (key: string, fields: Partial<Omit<ItemRow, "key">> & Pick<ItemRow, "title">): ItemRow => ({
  key,
  mark: null,
  until: null,
  detail: null,
  number: null,
  href: null,
  id: null,
  presses: [],
  ...fields,
});

/** The states an issue can be changed in: the open ones, which are the board's sections. */
const isOpen = (state: Item["state"]): boolean => (SECTIONS as readonly string[]).includes(state);

/** "12 done, 1 not planned": the closed issues under an epic, said apart because only the first is progress. */
const closedWords = (done: number, dropped: number) =>
  [done > 0 ? `${count(done)} done` : "", dropped > 0 ? `${count(dropped)} not planned` : ""].filter(Boolean).join(", ");

const linkedRow = (linked: Linked): ItemRow =>
  row(`${linked.isPull ? "pull" : "issue"}-${linked.number}`, { mark: mark(symbolOf(linked), wordOf(linked)), title: linked.title, number: linked.number, href: hrefOf(linked) });

const fixOf = (number: number, job: FixJob): ItemFix => ({ pull: number, label: FIX_LABEL[job], job });

/** A fix view's press (#7052, #7182): the button, or what came of a press in its place with the button beside it once it ended. */
function fixPresses(number: number, fix: NonNullable<FixView> | null): ItemPress[] {
  if (fix?.kind === "fix") return [{ kind: "fix", fix: fixOf(number, fix.job) }];
  if (fix?.kind === "pressed") return [{ kind: "chip", chip: chipOf(fix.press), again: fix.again && fix.job ? fixOf(number, fix.job) : null }];
  return [];
}

/** One pull request's state as the facts, in a few words: "#6871 · open · checks passing · in the merge queue". */
function pullFactsWords(pull: PullAt, now: Date): string {
  if (pull.state === "merged") return `#${pull.number} · merged${pull.mergedAt ? `, ${agoInline(pull.mergedAt, now)}` : ""}`;
  if (pull.state === "closed") return `#${pull.number} · closed without merging`;
  const facts = pull.facts;
  const parts = [`#${pull.number}`, pull.state === "draft" ? "draft" : "open", checksWords(pull)];
  if (facts && conflictsOf(facts)) parts.push(`conflicts with ${facts.baseRef ?? "main"}`);
  if (facts?.review === "changes_requested") parts.push("changes asked for");
  if (facts?.inQueue) parts.push("in the merge queue");
  else if (pull.state === "open" && openPullState(pull).who === "owner") parts.push("ready to merge");
  return parts.join(" · ");
}

/**
 * An issue's pull requests, at the top of its page (#6875 item 2): one row each, one state symbol and the facts, opening
 * the pull request on GitHub. Without one, an issue in review says so as a warning, and one in progress says there is
 * none yet. A merged pull request that did not close its issue says so, with a way to close it.
 */
function pullStrip(item: Item, now: Date, write: Writing, fixes: Fixes): ItemData["pulls"] {
  if (item.isPull) return null;
  const open = isOpen(item.state);
  const rows = item.pulls.map((pull): ItemRow => {
    const href = githubUrl(pull.number, true);
    if (pull.state === "merged" && open) {
      const words = `#${pull.number} merged, issue still open`;
      return row(`pull-${pull.number}`, {
        mark: mark("wt", "Merged, issue still open"),
        title: words,
        href,
        presses: write.can && item.pulls.length === 1 ? [{ kind: "close", label: "Close issue" }] : [],
      });
    }
    const fix = fixes.get(pull.number) ?? null;
    const busy = fixWords(fix) ?? "";
    const symbol: Symbol = pull.state === "merged" ? "mg" : pull.state === "closed" ? "off" : (fixSymbol(fix) ?? openPullState(pull).symbol);
    const words = pullFactsWords(pull, now) + (fix?.kind === "fixing" ? ` · ${fixingPhrase(fix.job)}` : busy ? ` · ${busy}` : "");
    return row(`pull-${pull.number}`, { mark: mark(symbol, words), title: words, href, presses: fixPresses(pull.number, fix) });
  });
  if (rows.length === 0) {
    if (item.state === "in_review") rows.push(row("none", { mark: mark("wt", "In review, no pull request linked"), title: "In review, no pull request linked" }));
    else if (item.state === "in_progress") rows.push(row("none", { mark: mark("idle", "No pull request yet"), title: "No pull request yet" }));
    else return null;
  }
  return { title: item.pulls.length > 1 ? "Pull requests" : "Pull request", count: item.pulls.length > 1 ? item.pulls.length : null, rows };
}

/**
 * An open pull request's way to a merge, as on the Pull board: one row each for its checks, its review, its base branch
 * and the merge queue, under the one thing they add up to. Merging itself stays on GitHub.
 */
function mergeSection(item: Item, now: Date, fixes: Fixes): ItemData["merge"] {
  const facts = item.facts;
  const line = (key: string, symbol: Symbol, word: string, title: string, detail: string, presses: ItemPress[] = []) => row(key, { mark: mark(symbol, word), title, detail, presses });
  if (!facts) return { title: "Merging", rows: [line("read", "idle", "Not read yet", "Not read from GitHub yet", "Its checks and review are read within a few minutes of a change.")], read: null };
  const base = facts.baseRef ?? "main";
  const checks = facts.checks;
  // "Fix conflicts" / "Fix checks" (#7052) sits on the row of what it fixes: the conflict's when there is one, else the checks'.
  const fix = fixes.get(item.number) ?? null;
  const fixOn: "base" | "checks" | null = fix ? (fix.job === "fix_ci" ? "checks" : "base") : null;
  const presses = fixPresses(item.number, fix);
  const busy = fixWords(fix) ?? "";
  const busyKind = fixSymbol(fix);
  const busyMark = busyKind ? mark(busyKind, fix?.kind === "pressed" ? fix.press.words : busy) : null;
  const on = (where: "base" | "checks", plain: ItemMark) => (fixOn === where && busyMark ? busyMark : plain);
  const failed = checks && checks.failed > 0 ? `: ${checks.failedNames.join(", ")}${checks.failed > checks.failedNames.length ? " and more" : ""}` : "";
  const checksRow = !checks
    ? line("checks", "idle", "Not read", "Checks", "Not read")
    : checks.failed > 0
      ? { ...line("checks", "bad", "Failed", "Checks", `${count(checks.failed)} of ${count(checks.total)} failed${failed}${fixOn === "checks" && busy ? `. ${busy}` : ""}`, fixOn === "checks" ? presses : []), mark: on("checks", mark("bad", "Failed")) }
      : checks.running > 0
        ? line("checks", "run", "Running", "Checks", `${count(checks.passed)} of ${count(checks.total)} passed, the rest running`)
        : checks.total === 0
          ? line("checks", "idle", "Not started", "Checks", "Not started")
          : line("checks", "ok", "Passed", "Checks", `${count(checks.passed)} of ${count(checks.total)} passed`);
  const reviewRow =
    facts.review === "approved"
      ? line("review", "ok", "Approved", "Review", "Approved")
      : facts.review === "changes_requested"
        ? line("review", "bad", "Changes asked for", "Review", "Changes asked for")
        : line("review", "idle", facts.review ? "None yet" : "Not read", "Review", facts.review ? "None yet" : "Not read");
  const baseRow = conflictsOf(facts)
    ? { ...line("base", "bad", "Conflict", `Into ${base}`, `Conflicts with ${base}${fixOn === "base" && busy ? `. ${busy}` : ""}`, fixOn === "base" ? presses : []), mark: on("base", mark("bad", "Conflict")) }
    : facts.mergeable === null
      ? line("base", "idle", "Not known yet", `Into ${base}`, "GitHub has not said whether it conflicts")
      : line("base", facts.mergeableState === "behind" ? "wt" : "ok", "No conflict", `Into ${base}`, facts.mergeableState === "behind" ? `No conflict, behind ${base}` : "No conflict");
  const byItself = facts.autoMerge ? "GitHub merges it once it may" : "";
  const queueRow =
    facts.inQueue === null
      ? line("queue", "idle", "Not read", "Merge queue", "Not read")
      : facts.inQueue
        ? line("queue", "wt", "In the queue", "Merge queue", "In the queue")
        : line("queue", "idle", "Not in the queue", "Merge queue", byItself || "Not in the queue");
  return { title: item.ready ? READY_WORD[item.ready.state] : "Draft", rows: [checksRow, reviewRow, baseRow, queueRow], read: `Read from GitHub ${agoInline(facts.readAt, now)}` };
}

/** Out of triage is the one move an issue waiting there is waiting for. The backlog expects a priority, so it is greyed until there is one. */
const toBacklog = (item: Item, editable: boolean): ItemPress[] =>
  editable && item.state === "triage" ? [{ kind: "backlog", can: item.priority !== null, why: item.priority ? "" : "Give it a priority first" }] : [];

/**
 * The issue's stall, under its state: flagged and since when, or released and when. A flagged one carries "Release it"
 * here unless the Now line above already does: that line leads with an open pull request or a live agent instead.
 */
function stallRow(stall: Stall | null, now: Date, nowLine: NowLine | null): ItemRow | null {
  if (!stall) return null;
  if (stall.releasedAt)
    return row("stall", {
      mark: mark("idle", "Released"),
      title: `Released ${agoInline(stall.releasedAt, now)}`,
      detail: "Nobody had worked on it for the release time, so it went back on the board.",
    });
  return row("stall", {
    mark: mark("wt", START_WORD.stuck),
    title: `${START_WORD.stuck} since ${agoInline(stall.stalledSince, now)}`,
    detail: `No activity since ${agoInline(stall.lastActivityAt, now)}${stall.lastBy ? `, last was ${stall.lastBy}` : ""}. ${releaseWords(stall, now)}.`,
    presses: nowLine?.action?.kind === "stall" ? [] : [{ kind: "release", issue: stall.number }],
  });
}

/** The State block: where it is on the board, and its stall. A flagged claim is what is true, so Stuck leads and the board is a small fact under it (#6950). */
function stateRows(item: Item, now: Date, stall: Stall | null, nowLine: NowLine | null, editable: boolean): ItemRow[] {
  const backlog = toBacklog(item, editable);
  const board = `On the board: ${wordOf(item)}, changed ${agoInline(item.changedAt, now)}`;
  const stalled = stall && !stall.releasedAt ? stall : null;
  const flagged = stallRow(stall, now, nowLine);
  if (stalled && flagged) return [flagged, row("board", { title: board, presses: backlog })];
  return [row("board", { mark: mark(symbolOf(item), wordOf(item)), title: board, presses: backlog }), ...(flagged ? [flagged] : [])];
}

/** What is happening on it now, and who acts next (#6950): one symbol, one sentence, and the one control where a person can act. */
function nowOf(item: Item, nowLine: NowLine | null, editable: boolean): ItemData["now"] {
  if (!nowLine || item.isPull) return null;
  const action = nowLine.action;
  const presses: ItemPress[] = !action
    ? []
    : action.kind === "card"
      ? [{ kind: "link", label: `Answer plan ${action.plan}`, href: action.href ?? WORK_PATH }]
      : action.kind === "stall"
        ? [
            { kind: "release", issue: item.number },
            { kind: "link", label: "Start another agent", href: "#agents" },
          ]
        : action.kind === "start"
          ? [{ kind: "link", label: "Start an agent", href: "#agents" }]
          : action.kind === "investigate"
            ? [{ kind: "investigate", issue: item.number }]
            : toBacklog(item, editable);
  return {
    mark: mark(nowLine.symbol, nowLine.words),
    until: nowLine.until?.toISOString() ?? null,
    words: nowLine.words,
    who: nowLine.who ? WHO_NEXT[nowLine.who] : null,
    presses,
  };
}

/** What an issue's Agents section is drawn from (server.ts reads it with the Now line, start-http.ts `forIssue`). */
export interface IssueAgents {
  /** The reader: their own sessions' links open, and whether a plan's agent row leads to its card on Work (#7385). */
  reader: { githubId: number; login: string; owner: boolean };
  /** Why no agent is started on this item, or null when one can be. */
  refusal: string | null;
  /** The open issues that block it (facts.ts `blockedBy`): said in place of the start control. */
  blockedBy: readonly number[];
  accounts: readonly Account[];
  starts: readonly StartRow[];
  /** The plan waiting for a yes, if there is one. */
  plan: Plan | null;
  /** The sessions at work on it (on an epic, on anything under it), started from the console or checked in by themselves. */
  agents: readonly WorkingAgent[];
  /** What the accounts that could be started are said to lack for this issue (gaps.ts `startWarnings`), once per connector: said before a press, never a refusal. */
  warnings: readonly WarningLine[];
  /** Who is live on it now (issue-now.ts `liveWords`), when someone is: a start then asks first. */
  live: string | null;
  /** Starts that reached a session since gone from the issue, or whose plan was posted (issue-now.ts `answeredStarts`). */
  answered: ReadonlyMap<number, "plan" | "session">;
  /** Its starts waiting in the start queue (#7018), each with whether this reader may cancel it. A build waiting for a yes is the plan's own row. */
  queued: readonly { row: QueueRow; cancel: boolean }[];
}

/** "Blocked by #6451 and 8 more" (#7181), the first blocker linked and every one named. */
export function blockedControl(blockers: readonly number[]): StartControl {
  const [first] = blockers;
  if (first === undefined) return null;
  return { kind: "blocked", lead: "Blocked by", first: { number: first, href: hrefOf({ isPull: false, number: first }) }, rest: blockersRest(blockers), all: `Blocked by ${blockers.map((number) => `#${number}`).join(", ")}` };
}

/** One start, as a row: its number (the one a person says, and `list_starts` answers), what it was for, who asked, and how far it got. */
function startRow(start: StartRow, now: Date, reader: IssueAgents["reader"], answered: "plan" | "session" | null): ItemRow {
  // A plan start whose plan was posted did its work; one whose session has left the issue did check in, so neither spins nor "did not check in".
  const state =
    answered === "plan"
      ? ({ symbol: "ok", word: "Plan posted", said: true } as const)
      : answered === "session"
        ? ({ symbol: "idle", word: "Checked in, since left this issue", said: true } as const)
        : startState(start, now, true);
  const failed = start.outcome === "failed" ? ` · ${failureWords(start.reason ?? "")}` : state.said ? ` · ${state.word}` : "";
  const by = start.byAgent ? `${start.by} (${start.byAgent})` : start.by;
  return row(`start-${start.id}`, {
    mark: mark(state.symbol, state.word),
    until: state.symbol === "run" ? new Date(start.at.getTime() + LIVE_MINUTES * 60_000).toISOString() : null,
    title: START_KIND_WORD[start.kind],
    detail: `${startLead({ start: start.id })}${start.account} · by ${by} · ${agoInline(start.at, now)}${failed}`,
    // A session's page opens only for the Claude account it runs in, so only that account's person is given the link.
    presses: start.sessionUrl && start.accountLogin === reader.login ? [{ kind: "session", href: start.sessionUrl }] : [],
  });
}

/** One agent on an issue's own page, which already says what the work is: the sentence for its state leads, whole. */
function agentRow(agent: WorkingAgent, now: Date, reader: IssueAgents["reader"]): ItemRow {
  return row(`agent-${agent.id}`, {
    mark: mark(agent.summary.symbol, agent.summary.words),
    until: agent.summary.until?.toISOString() ?? null,
    title: agent.summary.words,
    detail: `${agent.label} · ${startLead(agent)}${agent.workingOn === null ? "" : `#${agent.workingOn} · `}${agoInline(agent.lastSeenAt, now)}`,
    href: rowHref(agent, reader),
  });
}

/**
 * An issue's one Agents section (#6875 item 3): a row for each agent on it, whether the console started it or it
 * checked in by itself, one row per account (agent-talk.ts `rowsOf`), each saying what is true of its work. A start whose
 * session has not checked in yet is its own row. "Start an agent" sits in the section's header.
 */
export function agentsSection(data: IssueAgents, now: Date): ItemData["agents"] {
  const blocked = data.blockedBy.length ? blockedControl(data.blockedBy) : null;
  if (data.refusal && !blocked && !data.starts.length && !data.agents.length) return null;
  const kind = data.plan ? "build" : "plan";
  const ready = data.accounts.filter((account) => account.ready);
  // An account with no room this hour for a plan or build, at its usage limit or near full by its own meter (#7467), or
  // not picking up starts (#7087), is offered but cannot be pressed: the start would be refused.
  const full = (account: Account) => !account.planRoom || startsHeld(account, now) || notPickingUp(account);
  // While an agent is live on it, a press asks first (start-http.ts), and the menu says so before the press (#6950).
  const asks = data.live ? " (asks first)" : "";
  const verb = kind === "build" ? "Build the plan" : "Plan it";
  // The yes is to the plan on this page: a newer one posted since is not built by this press.
  const fields = (account: string): Record<string, string> => ({ kind, account, ...(data.plan ? { plan: String(data.plan.id) } : {}) });
  const waits = ready.every(full) ? " (waits in line)" : asks;
  const choices: StartChoice[] = [
    // With no account free now, the start waits in the start queue (#7018) instead of being refused, so it can always be pressed.
    { label: `${verb}, any free account${waits}`, fields: fields(""), disabled: false },
    ...ready.map((account) => ({
      label: `${verb} in ${account.label}${startsHeld(account, now) ? " (at its limit)" : notPickingUp(account) ? " (not picking up)" : asks}`,
      fields: fields(`${account.githubId}:${account.label}`),
      disabled: full(account),
    })),
    // A plan can be asked for again while one waits: the new one replaces it.
    ...(kind === "build" ? [{ label: `Plan it again${waits}`, fields: { kind: "plan", account: "" }, disabled: false }] : []),
  ];
  const control: StartControl = data.refusal
    ? blocked
    : ready.length
      ? { kind: "menu", label: kind === "build" ? "Build the plan" : "Start an agent", choices }
      : { kind: "setup", label: "Start an agent", href: ACCOUNTS_PATH, why: "No Claude account can be started yet" };
  // A session tied to its start only by its account and issue takes that start's number here, where its row stands in for the start's own.
  const numbered = <Agent extends WorkingAgent>(agent: Agent): Agent => (agent.start === null ? { ...agent, start: data.starts.find((start) => madeBy(start, agent))?.id ?? null } : agent);
  const agents = rowsOf(data.agents).map((one) => ({ ...numbered(one), earlier: one.earlier.map(numbered) }));
  const sessions = agents.flatMap((one) => [one, ...one.earlier]);
  const loose = data.starts.filter((start) => !sessions.some((agent) => madeBy(start, agent)));
  // The plan that waits is said by its agent's row while that session is on the page; otherwise it has a row of its own,
  // which says where it stands (plan-standing.ts). One whose build is in the start queue is said by that row.
  const stands = data.plan ? standingWords(data.plan.id, data.plan.standing) : null;
  const inLine = data.plan !== null && ["queued", "held", "starting"].includes(data.plan.standing.kind);
  const plan =
    data.plan && stands && !inLine && !agents.some((agent) => agent.planWaiting?.id === data.plan?.id)
      ? [
          row(`plan-${data.plan.id}`, {
            mark: mark(stands.symbol, stands.words),
            title: data.plan.standing.kind === "no_build" ? `Plan ${data.plan.id}: ${stands.words.toLowerCase()}` : stands.words,
            detail: `${data.plan.byLabel} · ${agoInline(data.plan.postedAt, now)}`,
          }),
        ]
      : [];
  const queued = data.queued
    .filter(({ row: line }) => line.state !== "needs_yes")
    .map(({ row: line, cancel }) => {
      const words = queueRowWords(line);
      return row(`queue-${line.id}`, {
        id: `queue-${line.id}`,
        mark: mark(line.state === "starting" ? "run" : "wt", words),
        title: kindTitle(line.kind),
        detail: `${queueRowLine(line)} · ${rowAsker(line)} · ${agoInline(line.createdAt, now)}`,
        presses: cancel && line.state !== "starting" ? [{ kind: "cancel", row: line.id }] : [],
      });
    });
  const rows = [...queued, ...plan, ...agents.map((agent) => agentRow(agent, now, data.reader)), ...loose.map((start) => startRow(start, now, data.reader, data.answered.get(start.id) ?? null))];
  return {
    count: rows.length,
    control,
    // A guess from the issue's words, said as one.
    warnings: data.warnings.map((line) => {
      // Its row on Starting agents, where that account's connectors are listed: the first account it names.
      const account = line.reported[0] ?? line.unlisted[0];
      return { words: warningSentence(line), href: account ? `${ACCOUNTS_PATH}#${accountAnchor(account)}` : ACCOUNTS_PATH };
    }),
    rows,
    empty: "None started.",
  };
}

/** The notes agents left on it, oldest first, as its page draws them; on an epic each says which issue under it it is on. */
export const notesOf = (notes: readonly Note[], now: Date, withIssue: boolean): ItemNote[] =>
  [...notes].reverse().map((note) => ({
    key: String(note.id),
    by: note.label ?? note.login,
    agent: note.label !== null,
    chip: NOTE_WORD[note.kind],
    issue: withIssue ? { number: note.issue, href: hrefOf({ isPull: false, number: note.issue }) } : null,
    when: ago(note.at, now),
    at: writtenDate(note.at),
    html: markdown(note.text),
  }));

/** Lines added and removed, the way a diff writes them. */
const changesOf = (facts: PullFacts): ItemDetail => ({ label: "Changes", kind: "changes", added: `+${count(facts.additions)}`, removed: `−${count(facts.deletions)}`, files: `in ${count(facts.files)} ${facts.files === 1 ? "file" : "files"}` });

function detailsOf(item: Item, editable: boolean): ItemDetail[] {
  const labels = item.labels.filter((label) => !HIDDEN_LABELS.has(label) && !label.startsWith("claimed:"));
  const on = item.assignees.length ? item.assignees.map((name) => ({ name, agent: false })) : item.claimedBy ? [{ name: item.claimedBy, agent: true }] : [];
  const priority = item.priority ? (PRIORITY_WORD[item.priority] ?? item.priority) : null;
  return [
    ...(item.epic ? [{ label: "Epic", kind: "link", value: item.epic.title, href: hrefOf(item.epic) } as const] : []),
    ...(editable ? [{ label: "Priority", kind: "priority" } as const] : priority ? [{ label: "Priority", kind: "text", value: priority, faint: false } as const] : []),
    { label: "Asked by", kind: "people", people: [{ name: item.askedBy, agent: false }], none: "" },
    ...(item.isPull ? [] : [{ label: "On it", kind: "people", people: on, none: "No one yet" } as const]),
    ...(item.facts?.headRef ? [{ label: "Branch", kind: "mono", value: item.facts.headRef } as const] : []),
    ...(item.facts ? [changesOf(item.facts)] : []),
    { label: "Opened", kind: "text", value: writtenDate(item.createdAt), faint: false },
    ...(item.closedAt ? [{ label: item.state === "merged" ? "Merged" : "Closed", kind: "text", value: writtenDate(item.closedAt), faint: false } as const] : []),
    ...(item.byHand ? [{ label: "Done by", kind: "text", value: "A person, by hand", faint: false } as const] : []),
    ...(labels.length ? [{ label: "Labels", kind: "chips", values: labels } as const] : []),
  ];
}

/** What the page of one issue or pull request is drawn from, besides the item itself. */
export interface ItemFacts {
  write: Writing;
  stall: Stall | null;
  fixes: Fixes;
  /** What is happening on it now (issue-now.ts), with where its card is for this reader; null for a pull request. */
  now: NowLine | null;
  /** The Agents section's facts; null for a pull request. */
  agents: IssueAgents | null;
  notes: readonly Note[];
  /** True on an epic, whose notes are its issues' too: each says which one. */
  notesWithIssue: boolean;
}

/** `GET /issues/:n.json` and `/pulls/:n.json`: one issue or pull request with every word its page shows (#7400). */
export function itemData(item: Item, facts: ItemFacts, now: Date): ItemData {
  const editable = facts.write.can && !item.isPull && isOpen(item.state);
  const closed = item.closedAt ? `, ${item.state === "merged" ? "merged" : "closed"} ${agoInline(item.closedAt, now)}` : "";
  const unfinished = item.children.filter((child) => child.state !== "done" && child.state !== "dropped");
  const finished = item.children.filter((child) => child.state === "done" || child.state === "dropped");
  const done = item.children.filter((child) => child.state === "done").length;
  const planned = item.children.filter((child) => child.state !== "dropped").length;
  const priorityWord = item.priority ? (PRIORITY_WORD[item.priority] ?? item.priority) : "None";
  return {
    number: item.number,
    pull: item.isPull,
    title: item.title,
    kind: item.isPull ? "Pull request" : item.children.length ? "Epic" : "Issue",
    href: hrefOf(item),
    githubHref: githubUrl(item.number, item.isPull),
    // An issue's list is the Roadmap's All issues tab (#7181); the open pull requests are rows of Work (#7420).
    home: item.isPull ? WORK_PATH : issuesHref({}),
    byline: { author: item.author, words: `opened this${item.askedByAuthor ? "" : ` for ${item.askedBy}`}, ${agoInline(item.createdAt, now)}${closed}` },
    now: nowOf(item, facts.now, editable),
    pulls: pullStrip(item, now, facts.write, facts.fixes),
    children: item.children.length
      ? {
          title: "Issues under it",
          count: `${count(done)} of ${count(planned)} done`,
          open: unfinished.map(linkedRow),
          empty: "Everything under it is finished.",
          finished: finished.length ? { words: closedWords(done, finished.length - done), rows: finished.map(linkedRow) } : null,
        }
      : null,
    description: { title: item.isPull ? "Summary" : "Description", html: item.body?.trim() ? markdown(item.body) : null, empty: "Nothing was written." },
    notes: notesOf(facts.notes, now, facts.notesWithIssue),
    comments: item.comments,
    state: stateRows(item, now, facts.stall, facts.now, editable),
    merge: item.isPull && (item.state === "open" || item.state === "draft") ? mergeSection(item, now, facts.fixes) : null,
    agents: item.isPull || !facts.agents ? null : agentsSection(facts.agents, now),
    linked: item.isPull
      ? { title: "Closes", count: null, rows: item.linked.map(linkedRow), empty: "It names no issue." }
      : { title: "Pull requests", count: item.linked.length || null, rows: item.linked.map(linkedRow), empty: "None yet." },
    details: detailsOf(item, editable),
    priority: editable
      ? {
          word: priorityWord,
          label: `Priority: ${item.priority ? priorityWord : "none"}. Change it`,
          // Only an issue still in triage can go without one.
          choices: [...PRIORITIES.map((value) => ({ value, word: PRIORITY_WORD[value] ?? value, on: item.priority === value })), ...(item.state === "triage" ? [{ value: "none", word: "None", on: item.priority === null }] : [])],
        }
      : null,
    // Closing is rare, so it lives in the menu and not on the page.
    ending: { close: facts.write.can && !item.isPull && isOpen(item.state), reopen: facts.write.can && !item.isPull && !isOpen(item.state) },
    write: { can: facts.write.can, why: facts.write.why },
    textMost: TEXT_MAX,
  };
}

/** `GET /issues/:n/comments.json`: the comments GitHub holds, or why none are shown. Null where the console is not connected. */
export function commentsData(comments: Comments | null, now: Date): CommentsData {
  if (comments === null) return { rows: [], more: null, problem: "The console is not connected to GitHub, so comments are not shown." };
  if ("problem" in comments) return { rows: [], more: null, problem: `Comments could not be read just now: ${comments.problem}` };
  return {
    rows: comments.comments.map((comment, index) => ({ key: String(index), author: comment.author, when: ago(comment.at, now), at: writtenDate(comment.at), html: markdown(comment.body) })),
    more: comments.more ? "Later comments are not shown here." : null,
    problem: null,
  };
}

const KIND_WORD: Record<string, string> = { bug: "Bug", enhancement: "Enhancement" };

/** `GET /issues/new.json` (the IssueNew board): what a new issue can be given, and whether this reader may file one. */
export function newIssueData(choices: IssueChoices, asker: string, write: Writing): NewIssueData {
  return {
    can: write.can,
    why: write.why,
    asker,
    // A new issue waits in triage unless it is sent on: the backlog expects a priority, and triage is where one is given.
    where: [
      { value: "triage", word: "Triage" },
      { value: "backlog", word: "Backlog" },
    ],
    priorities: [{ value: "", word: "No priority" }, ...PRIORITIES.map((value) => ({ value, word: PRIORITY_WORD[value] ?? value }))],
    epics: [{ value: "", word: "No epic" }, ...choices.epics.map((epic) => ({ value: String(epic.number), word: epic.title }))],
    areas: [{ value: "", word: "No area" }, ...choices.areas.map((area) => ({ value: area, word: area.replace(/^area:/, "") }))],
    kinds: [{ value: "", word: "No kind" }, ...KINDS.map((kind) => ({ value: kind, word: KIND_WORD[kind] ?? kind }))],
    titleMost: TITLE_MAX,
    textMost: TEXT_MAX,
    home: issuesHref({}),
  };
}
