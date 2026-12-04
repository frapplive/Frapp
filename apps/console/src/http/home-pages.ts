/**
 * Home: the console's first page. It holds only what waits on the person
 * signed in (src/home.ts), each a row that opens the thing, and one line
 * when nothing does.
 */

import type { SeenAgent } from "../agent-door.js";
import { WAITING_ALONE, WAITING_KINDS, WAITING_WORD, type Waiting, type WaitingKind } from "../home.js";
import type { Session } from "../sessions.js";
import { hrefOf, type IssueRow, type PullRow } from "../work.js";
import { agoInline, count, emptyRow, escapeHtml, face, heading, shell, status } from "./pages.js";

/** The kind the address asks to read at length; anything else is the whole page. */
export const parseShow = (query: URLSearchParams): WaitingKind | undefined => WAITING_KINDS.find((kind) => kind === query.get("show"));

const number = (value: number) => `<span class="mono">#${value}</span>`;
const when = (date: Date, now: Date) => `<span class="fa sm">${escapeHtml(agoInline(date, now))}</span>`;
const row = (href: string, symbol: string, title: string, chips: string, about: string, at: Date, now: Date) =>
  `<a class="r t" href="${href}">${symbol}<div class="bx"><div class="ttl"><span class="tt el">${escapeHtml(title)}</span>${chips}</div>` +
  `<div class="mt el">${about}</div></div>${when(at, now)}</a>`;

/** Whether its checks passed is not in the copy yet (#6801): the row says so instead of guessing. */
const pullRow = (pull: PullRow, now: Date) =>
  row(
    hrefOf({ isPull: true, number: pull.number }),
    status("wt", "Open, checks not known"),
    pull.title,
    "",
    `Pull request ${number(pull.number)} · Checks not known · Asked by ${escapeHtml(pull.askedBy)}`,
    pull.changedAt,
    now,
  );

const AGENT_WORD: Record<string, string> = { blocked: "Blocked", waiting_for_review: "Waiting for review" };

/** The row opens what the agent is on. A session's own link opens only for the Claude account that owns it, so it is not offered. */
function agentRow(agent: SeenAgent, now: Date): string {
  const word = AGENT_WORD[agent.state ?? ""] ?? "Waiting";
  return (
    `<a class="r t" href="${agent.workingOn === null ? "/agents" : hrefOf({ isPull: false, number: agent.workingOn })}">${status(agent.state === "blocked" ? "wt" : "dr", word)}` +
    `<div class="bx"><div class="ttl"><span class="tt el${agent.workingOn === null ? " mu" : ""}">${escapeHtml(agent.workingOn === null ? "No issue named" : (agent.title ?? `Issue ${agent.workingOn}`))}</span></div>` +
    `<div class="mt mid gap"><span class="who">${face(agent.label, true, true)}</span><span class="el">${escapeHtml(agent.label)} · ${word}` +
    (agent.workingOn === null ? "" : ` · ${number(agent.workingOn)}`) +
    `</span></div></div>${when(agent.checkedInAt ?? agent.lastSeenAt, now)}</a>`
  );
}

const PRIORITY_WORD: Record<string, string> = { P1: "Urgent", P2: "High" };
const ISSUE_SYMBOL: Record<Exclude<WaitingKind, "merge" | "agents">, string> = {
  incidents: status("bad", "Open incident"),
  by_hand: status("wt", "Done by hand"),
  triage: status("dr", "Triage, no priority"),
};

const issueRow = (kind: keyof typeof ISSUE_SYMBOL) => (issue: IssueRow, now: Date) =>
  row(
    hrefOf({ isPull: false, number: issue.number }),
    ISSUE_SYMBOL[kind],
    issue.title,
    issue.priority && PRIORITY_WORD[issue.priority] ? `<span class="chip">${PRIORITY_WORD[issue.priority]}</span>` : "",
    `Issue ${number(issue.number)}${issue.areas[0] ? ` · ${escapeHtml(issue.areas[0])}` : ""} · Asked by ${escapeHtml(issue.askedBy)}`,
    issue.changedAt,
    now,
  );

/** One kind: its name, how many wait, its rows, and the way to the rest of them. */
function kindSection<Row>(kind: WaitingKind, group: { total: number; rows: Row[] }, draw: (one: Row, now: Date) => string, now: Date, alone: boolean): string {
  if (group.total === 0 && !alone) return "";
  const more =
    group.total > group.rows.length
      ? alone
        ? `<span class="fa sm tail">The first ${WAITING_ALONE}</span>`
        : `<a href="/?show=${kind}">Show all ${count(group.total)}</a>`
      : "";
  return (
    `<section class="st"><div class="sec">${WAITING_WORD[kind]} <span class="n">${count(group.total)}</span>${more}</div>` +
    `<div class="grp">${group.rows.length ? group.rows.map((one) => draw(one, now)).join("") : emptyRow("None waiting.")}</div></section>`
  );
}

export function homePage(session: Session, waiting: Waiting, now: Date, show?: WaitingKind): string {
  const one = (kind: WaitingKind) => !show || show === kind;
  const sections =
    (one("merge") ? kindSection("merge", waiting.merge, pullRow, now, show === "merge") : "") +
    (one("agents") ? kindSection("agents", waiting.agents, agentRow, now, show === "agents") : "") +
    (one("incidents") ? kindSection("incidents", waiting.incidents, issueRow("incidents"), now, show === "incidents") : "") +
    (one("by_hand") ? kindSection("by_hand", waiting.by_hand, issueRow("by_hand"), now, show === "by_hand") : "") +
    (one("triage") ? kindSection("triage", waiting.triage, issueRow("triage"), now, show === "triage") : "");
  // Before the first copy, nothing is known to wait: saying "nothing" would be a guess.
  const nothing = waiting.copied
    ? `<div class="grp"><div class="r">${status("ok", "Nothing waiting")}<span class="mu">Nothing is waiting on you.</span></div></div>`
    : `<div class="grp">${emptyRow("Nothing has been copied from GitHub yet.")}</div>`;
  const back = show ? `<div class="mid fl"><span class="fx"></span><a href="/">All of Home</a></div>` : "";
  const title = `Waiting on you${waiting.total > 0 ? ` <span class="n">${count(waiting.total)}</span>` : ""}`;
  return shell("/", session, "Home", heading("Home"), back + `<div class="sec lead">${title}</div>` + `<div class="stack">${sections || nothing}</div>`);
}
