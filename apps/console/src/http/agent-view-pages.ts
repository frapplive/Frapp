/**
 * The pages that show agents at work: the Agents page, grouped by the epic
 * each agent is working under, and the page of one agent.
 *
 * An agent's page is a view, not a link into Claude. A session's link opens
 * only for the Claude account that owns it, and the person looking is
 * usually signed in to another, so the console shows what the agent told it
 * and did: its issue and epic, its state, its branch and pull request, its
 * notes and messages, and its calls. A person writes to the agent from
 * here; the agent is handed the message with its next call.
 */

import type { Call, Outcome } from "../agent-door.js";
import type { Message, Note, NoteKind, WorkingAgent } from "../agent-talk.js";
import { TEXT_MOST } from "../agent-talk.js";
import type { Session } from "../sessions.js";
import { hrefOf, type Linked } from "../work.js";
import { markdown } from "./markdown.js";
import { ago, agoInline, emptyRow, escapeHtml, face, heading, icon, menu, post, section, shell, status, writtenDate, type Symbol } from "./pages.js";
import { symbolOf, wordOf } from "./work-pages.js";

const STATE_WORD: Record<string, string> = { starting: "Starting", working: "Working", blocked: "Blocked", waiting_for_review: "Waiting for review", done: "Done" };
const STATE_SYMBOL: Record<string, Symbol> = { starting: "run", working: "run", blocked: "wt", waiting_for_review: "dr", done: "ok" };
const NOTE_WORD: Record<NoteKind, string> = { progress: "Progress", question: "Question", finding: "Finding", handoff: "Handoff" };
const OUTCOME_WORD: Record<Outcome, string> = { ok: "Done", refused: "Refused", invalid: "Not valid", failed: "Failed" };
const OUTCOME_SYMBOL: Record<Outcome, Symbol> = { ok: "ok", refused: "bad", invalid: "wt", failed: "bad" };

export const agentHref = (agent: Pick<WorkingAgent, "id">) => `/agents/${agent.id}`;
const callsHref = (agent: Pick<WorkingAgent, "id">) => `/settings/gateway?session=${agent.id}#calls`;

const stateWord = (agent: WorkingAgent) => (agent.state ? (STATE_WORD[agent.state] ?? "Calling") : "Has not checked in");
const stateSymbol = (agent: WorkingAgent) => status(agent.state ? (STATE_SYMBOL[agent.state] ?? "idle") : "idle", stateWord(agent));

/** An agent's account: a rounded square, where a person is a circle. */
const account = (name: string) => `<span class="who">${face(name, true, true)}<span class="el">${escapeHtml(name)}</span></span>`;
const person = (name: string) => `<span class="who">${face(name)}<span class="el">${escapeHtml(name)}</span></span>`;

const linkedRow = (linked: Linked) =>
  `<a class="r d" href="${hrefOf(linked)}">${status(symbolOf(linked), wordOf(linked))}<span class="fx el">${escapeHtml(linked.title)}</span><span class="mono mu">#${linked.number}</span></a>`;

const workTitle = (agent: WorkingAgent) => agent.work?.title ?? agent.title ?? (agent.workingOn === null ? "No issue named" : `Issue ${agent.workingOn}`);

/** One agent as a row. The row opens the agent's page, where everything about it is. */
function agentRow(agent: WorkingAgent, now: Date, narrow = false): string {
  const pull = !narrow && agent.pull && agent.pull.number !== agent.workingOn ? `<span class="mid gap x-for">${status(symbolOf(agent.pull), `Pull request: ${wordOf(agent.pull)}`)}<span class="mono mu">#${agent.pull.number}</span></span>` : "";
  return (
    `<a class="r t ag" href="${agentHref(agent)}">${stateSymbol(agent)}` +
    `<div class="bx"><div class="ttl"><span class="tt${agent.workingOn === null ? " mu" : ""} el">${escapeHtml(workTitle(agent))}</span>${agent.workingOn === null ? "" : `<span class="mono mu">#${agent.workingOn}</span>`}</div>` +
    `<div class="mt mid gap">${account(agent.label)}<span class="el">${escapeHtml(stateWord(agent))}${narrow ? "" : `<span class="x-for"> · for ${escapeHtml(agent.login)}</span>`} · ${narrow ? "" : `<span class="x-for">last call </span>`}${escapeHtml(agoInline(agent.lastSeenAt, now))}</span></div></div>` +
    `${pull}${icon("open", "cv")}</a>`
  );
}

/** The Agents page: every session at work, under the epic it is working for. */
export function agentsPage(session: Session, agents: readonly WorkingAgent[], now: Date): string {
  // Groups in the order of their most recent call: the list arrives newest first.
  const groups = new Map<string, { epic: Linked | null; named: boolean; agents: WorkingAgent[] }>();
  for (const agent of agents) {
    const key = agent.epic ? `e${agent.epic.number}` : agent.workingOn === null ? "none" : "loose";
    const group = groups.get(key);
    if (group) group.agents.push(agent);
    else groups.set(key, { epic: agent.epic, named: agent.workingOn !== null, agents: [agent] });
  }
  // What has an epic comes first; what names no issue comes last.
  const order = (key: string) => (key === "none" ? 2 : key === "loose" ? 1 : 0);
  const body = [...groups.entries()]
    .sort(([a], [b]) => order(a) - order(b))
    .map(([, group]) =>
      section(group.epic ? escapeHtml(group.epic.title) : group.named ? "Not under an epic" : "No issue named", group.agents.map((agent) => agentRow(agent, now)).join(""), {
        count: group.agents.length,
        ...(group.epic ? { link: `<a href="${hrefOf(group.epic)}">Open the epic</a>` } : {}),
      }),
    )
    .join("");
  return shell(
    "/agents",
    session,
    "Agents",
    heading("Agents", `<span class="fx"></span><a class="btn gh sm" href="/settings/gateway">The gateway</a>`),
    body || section("Sessions", emptyRow("No agent has called in the last day."), { count: 0 }),
  );
}

/** The agents on an issue, or on anything under an epic, for the side of that issue's page. Nothing when there are none. */
export const agentsOnSection = (agents: readonly WorkingAgent[], now: Date) =>
  agents.length ? section("Agents on it", agents.map((agent) => agentRow(agent, now, true)).join(""), { count: agents.length }) : "";

const stamp = (at: Date, now: Date) => `<span class="fa sm" title="${escapeHtml(writtenDate(at))}">${escapeHtml(ago(at, now))}</span>`;

const noteEntry = (note: Note, now: Date, withIssue: boolean) =>
  `<article class="cm">${face(note.label ?? note.login, false, note.label !== null)}<div class="bx"><div class="by"><span class="tt">${escapeHtml(note.label ?? note.login)}</span>` +
  `<span class="chip">${NOTE_WORD[note.kind]}</span>${withIssue ? `<a class="mono mu" href="${hrefOf({ isPull: false, number: note.issue })}">#${note.issue}</a>` : ""}${stamp(note.at, now)}</div>` +
  `<div class="md">${markdown(note.text)}</div></div></article>`;

/** The notes on an issue, for that issue's page. Nothing when there are none. */
export const notesSection = (notes: readonly Note[], now: Date, withIssue: boolean) =>
  notes.length
    ? `<section class="st" id="notes"><div class="sec">Notes from agents <span class="n">${notes.length}</span></div><div class="grp">${[...notes].reverse().map((note) => noteEntry(note, now, withIssue)).join("")}</div></section>`
    : "";

function messageEntry(message: Message, agent: WorkingAgent, now: Date): string {
  const mine = message.fromSessionId === agent.id;
  const from = message.fromLabel ?? message.fromLogin;
  const to = mine
    ? message.toLogin
      ? `To ${message.toLogin}`
      : message.toIssue !== null
        ? `To the agent on #${message.toIssue}`
        : message.toLabel
          ? `To ${message.toLabel}`
          : "To another agent"
    : message.toIssue !== null
      ? `To the agent on #${message.toIssue}`
      : message.toSessionId
        ? "To this agent"
        : `To every ${message.toLabel ?? agent.label} session`;
  // A message for this agent is heard on its next call: the symbol says whether that has happened.
  const heard = mine ? "" : message.readAt ? status("ok", `Handed over ${agoInline(message.readAt, now)}`) : status("wt", "Waits for its next call");
  return (
    `<article class="cm">${face(from, false, message.fromLabel !== null)}<div class="bx"><div class="by"><span class="tt">${escapeHtml(from)}</span>` +
    `<span class="chip">${escapeHtml(to)}</span>${heard}${stamp(message.at, now)}</div><div class="md">${markdown(message.text)}</div></div></article>`
  );
}

function callRow(call: Call, now: Date): string {
  const word = OUTCOME_WORD[call.outcome];
  const about = call.target ?? call.workingOn;
  return (
    `<div class="r d">${status(OUTCOME_SYMBOL[call.outcome], word)}<span class="mono el">${escapeHtml(call.tool ?? call.method)}</span>` +
    (about === null ? "" : `<a class="mono mu" href="${hrefOf({ isPull: false, number: about })}">#${about}</a>`) +
    `<span class="fx"></span>${stamp(call.at, now)}</div>`
  );
}

export interface AgentViewData {
  agent: WorkingAgent;
  notes: readonly Note[];
  messages: readonly Message[];
  calls: { total: number; rows: readonly Call[] };
  now: Date;
  /** What went wrong with the message just written, and what was typed. */
  problem?: string;
  draft?: string;
}

export function agentViewPage(session: Session, data: AgentViewData): string {
  const { agent, now } = data;
  // One thread, oldest first, so the newest sits above the box a person writes in.
  const thread = [
    ...data.notes.map((note) => ({ at: note.at, html: noteEntry(note, now, note.issue !== agent.workingOn) })),
    ...data.messages.map((message) => ({ at: message.at, html: messageEntry(message, agent, now) })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  const form = post(
    session,
    `${agentHref(agent)}/message`,
    (data.problem ? `<p class="say" role="alert">${status("bad", "Not sent")}<span>${escapeHtml(data.problem)}</span></p>` : "") +
      `<textarea class="ta" name="text" rows="3" required maxlength="${TEXT_MOST}" placeholder="Message ${escapeHtml(agent.label)}" aria-label="Message ${escapeHtml(agent.label)}">${escapeHtml(data.draft ?? "")}</textarea>` +
      `<div class="mid"><span class="fx"></span><button class="btn sm" type="submit">Send</button></div>`,
    ' class="cmf" data-once',
  );
  const talk =
    `<section class="st" id="talk"><div class="sec">Notes and messages${thread.length ? ` <span class="n">${thread.length}</span>` : ""}</div>` +
    `<div class="grp">${thread.map((entry) => entry.html).join("")}${form}</div></section>`;

  const shown = data.calls.rows.length;
  const calls = section("Calls", shown ? data.calls.rows.map((call) => callRow(call, now)).join("") : emptyRow("No calls yet."), {
    count: data.calls.total,
    link: `<a href="${escapeHtml(callsHref(agent))}">${data.calls.total > shown ? "All of them" : "In the log"}</a>`,
  });

  const state =
    `<div class="r">${stateSymbol(agent)}<div class="bx"><div class="tt">${escapeHtml(stateWord(agent))}</div>` +
    `<div class="mt">Last call ${escapeHtml(agoInline(agent.lastSeenAt, now))}</div></div></div>`;
  const work =
    (agent.work ? linkedRow(agent.work) : emptyRow(agent.workingOn === null ? "No issue named." : `The copy of GitHub has no #${agent.workingOn}.`)) +
    (agent.epic && agent.epic.number !== agent.work?.number ? linkedRow(agent.epic) : "") +
    (agent.pull && agent.pull.number !== agent.work?.number ? linkedRow(agent.pull) : "");
  const facts =
    `<dt>Connection</dt><dd>${account(agent.label)}</dd>` +
    `<dt>Acting for</dt><dd>${person(agent.login)}</dd>` +
    (agent.branch ? `<dt>Branch</dt><dd><span class="mono el" title="${escapeHtml(agent.branch)}">${escapeHtml(agent.branch)}</span></dd>` : "") +
    (agent.checkedInAt ? `<dt>Checked in</dt><dd title="${escapeHtml(writtenDate(agent.checkedInAt))}">${escapeHtml(ago(agent.checkedInAt, now))}</dd>` : "") +
    (agent.startedAt ? `<dt>Started</dt><dd>${escapeHtml(writtenDate(agent.startedAt))}</dd>` : "") +
    (agent.clientName ? `<dt>Client</dt><dd>${escapeHtml(agent.clientName)}</dd>` : "");

  // The session's own link opens only for the Claude account behind this connection, so it is a small item that says so.
  const more = menu(
    "More for this agent",
    icon("more", "dots"),
    `<a class="mi" href="${escapeHtml(callsHref(agent))}">Its calls in the log</a>` +
      (agent.sessionLink ? `<a class="mi" href="${escapeHtml(agent.sessionLink)}" rel="noreferrer">${icon("out")}Open in Claude, as ${escapeHtml(agent.label)}</a>` : ""),
  );
  const header =
    `<a class="ib bk" href="/agents" aria-label="Back to agents" title="Back to agents">${icon("back")}</a>` +
    `<h1 class="two" title="${escapeHtml(workTitle(agent))}">${escapeHtml(workTitle(agent))}</h1>${agent.workingOn === null ? "" : `<span class="mono mu no">#${agent.workingOn}</span>`}<span class="fx"></span>${more}`;
  const body =
    `<div class="g21"><div class="stack">${talk}${calls}</div>` +
    `<div class="stack">${section("State", state)}${section("Working on", work)}` +
    `<section class="st"><div class="sec">Details</div><div class="grp pad"><dl class="kv">${facts}</dl></div></section></div></div>`;
  return shell("/agents", session, `${agent.label} · ${workTitle(agent)}`, header, body);
}
