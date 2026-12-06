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

import type { Gap } from "../gaps.js";
import type { Call, Outcome } from "../call-log.js";
import type { AgentRow, Message, Note, NoteKind, WorkingAgent } from "../agent-talk.js";
import { rowsOf, TEXT_MOST } from "../agent-talk.js";
import type { Group } from "../agent-state.js";
import type { Session } from "../sessions.js";
import { hrefOf, type Linked } from "../work.js";
import type { AnyKind } from "../starts.js";
import { markdown } from "./markdown.js";
import { ago, agoInline, emptyRow, escapeHtml, face, heading, icon, kindMark, menu, post, section, shell, startLead, status, writtenDate, type Symbol } from "./pages.js";
import { CARDS_PATH } from "./card-pages.js";
import { symbolOf, wordOf } from "./work-pages.js";
import { usageSection } from "./usage-pages.js";
import type { AccountUsage } from "../usage.js";

const NOTE_WORD: Record<NoteKind, string> = { progress: "Progress", question: "Question", finding: "Finding", handoff: "Handoff" };
const OUTCOME_WORD: Record<Outcome, string> = { ok: "Done", refused: "Refused", invalid: "Not valid", failed: "Failed" };
const OUTCOME_SYMBOL: Record<Outcome, Symbol> = { ok: "ok", refused: "bad", invalid: "wt", failed: "bad" };

export const agentHref = (agent: Pick<WorkingAgent, "id">) => `/agents/${agent.id}`;
const callsHref = (agent: Pick<WorkingAgent, "id">) => `/settings/gateway?session=${agent.id}#calls`;

/** What is true of the agent's work, and its symbol: one sentence, made in agent-state.ts. */
const stateWord = (agent: WorkingAgent) => agent.summary.words;
const stateSymbol = (agent: WorkingAgent) => status(agent.summary.symbol, stateWord(agent), agent.summary.until);

/** Where a row opens: a plan waiting for a yes opens its card in the "Needs you" inbox, which is where it is answered; anything else the agent's page. */
const rowHref = (agent: WorkingAgent) => (agent.planWaiting?.card ? `${CARDS_PATH}#card-${agent.planWaiting.card}` : agentHref(agent));

/** An agent's account: a rounded square, where a person is a circle. */
const account = (name: string) => `<span class="who">${face(name, true, true)}<span class="el">${escapeHtml(name)}</span></span>`;
const person = (name: string) => `<span class="who">${face(name)}<span class="el">${escapeHtml(name)}</span></span>`;

const linkedRow = (linked: Linked) =>
  `<a class="r d" href="${hrefOf(linked)}">${status(symbolOf(linked), wordOf(linked))}<span class="fx el">${escapeHtml(linked.title)}</span><span class="mono mu">#${linked.number}</span></a>`;

const workTitle = (agent: WorkingAgent) => agent.work?.title ?? agent.title ?? (agent.workingOn === null ? "No issue named" : `Issue ${agent.workingOn}`);

/**
 * One agent as a row: its work, its account, the sentence for its state, and
 * when it last called. `narrow` is the row on an issue's own page, which
 * already says what the work is: the sentence leads there, whole.
 */
export function agentRow(agent: WorkingAgent & Partial<Pick<AgentRow, "stages">> & { cannotReach?: string }, now: Date, narrow = false): string {
  const stages = agent.stages ? ` · ${agent.stages}` : "";
  // What its account reported it cannot reach (gaps.ts), said in the state line of a row that needs a person.
  const gap = agent.cannotReach ? ` · ${agent.cannotReach}` : "";
  if (narrow) {
    return (
      `<a class="r t ag" href="${rowHref(agent)}">${stateSymbol(agent)}` +
      `<div class="bx"><div class="tt">${escapeHtml(stateWord(agent))}</div>` +
      `<div class="mt mid gap">${account(agent.label)}<span class="el">${startLead(agent)}${agent.workingOn === null ? "" : `#${agent.workingOn} · `}${escapeHtml(agoInline(agent.lastSeenAt, now))}</span></div></div>` +
      `${icon("open", "cv")}</a>`
    );
  }
  return (
    `<a class="r t ag" href="${rowHref(agent)}">${stateSymbol(agent)}` +
    `<div class="bx"><div class="ttl"><span class="tt${agent.workingOn === null ? " mu" : ""} el">${escapeHtml(workTitle(agent))}</span>${agent.workingOn === null ? "" : `<span class="mono mu">#${agent.workingOn}</span>`}</div>` +
    `<div class="mt mid gap">${account(agent.label)}<span class="el">${startLead(agent)}${escapeHtml(stateWord(agent))}${escapeHtml(gap)}<span class="x-for">${escapeHtml(stages)} · for ${escapeHtml(agent.login)}</span> · <span class="x-for">last call </span>${escapeHtml(agoInline(agent.lastSeenAt, now))}</span></div></div>` +
    `${icon("open", "cv")}</a>`
  );
}

const GROUP_TITLE: Record<Group, string> = { needs_you: "Needs you", working: "Working", stuck: "Stuck", finished: "Finished today" };
const GROUP_EMPTY: Record<Exclude<Group, "finished">, string> = { needs_you: "Nothing waits on a person.", working: "No agent is working.", stuck: "None." };

export type AgentsView = "groups" | "epic";

/**
 * The Agents page. It answers "what is happening" first: one row per issue
 * in each account (agent-talk.ts `rowsOf`), grouped by what needs to happen
 * next (agent-state.ts): what needs a person, what is working, what is
 * stuck, and, folded, what finished. "By epic" is the second view: the same
 * rows that are not finished, under the epic each is working for.
 */
export function agentsPage(
  session: Session,
  agents: readonly WorkingAgent[],
  now: Date,
  view: AgentsView = "groups",
  gaps: readonly Gap[] = [],
  usage: readonly { login: string; label: string; usage: AccountUsage }[] = [],
): string {
  const rows = rowsOf(agents);
  /** "Cannot reach Sentry, gh": the open gaps of an agent's account, for a row in "Needs you". */
  const cannotReach = (row: AgentRow) => {
    const what = gaps.filter((gap) => gap.githubId === row.githubId && gap.label === row.label).map((gap) => gap.what);
    return what.length ? { ...row, cannotReach: `Cannot reach ${what.join(", ")}` } : row;
  };
  const toggle =
    `<span class="seg" role="group" aria-label="View">` +
    `<a href="/agents"${view === "groups" ? ' class="on" aria-current="page"' : ""}>What needs to happen</a>` +
    `<a href="/agents?view=epic"${view === "epic" ? ' class="on" aria-current="page"' : ""}>By epic</a></span>`;
  const header = heading("Agents", `${toggle}<span class="fx"></span><a class="btn gh sm" href="/settings/gateway">MCP gateway</a>`);
  if (view === "epic") return shell("/agents", session, "Agents", header, byEpic(rows.filter((row) => !row.summary.finished), now));
  const of = (group: Group) => rows.filter((row) => row.summary.group === group);
  const finished = of("finished");
  // What each account has done today and this week leads (usage.ts), so a person sees an account near its limit before starting more in it.
  const body =
    (usage.length ? usageSection(usage, now) : "") +
    (["needs_you", "working", "stuck"] as const)
      .map((group) => {
        const in_ = of(group);
        // "Stuck" says nothing when nothing is.
        if (group === "stuck" && in_.length === 0) return "";
        const drawn = in_.map((row) => agentRow(group === "needs_you" ? cannotReach(row) : row, now));
        return section(GROUP_TITLE[group], in_.length ? drawn.join("") : emptyRow(GROUP_EMPTY[group]), { count: in_.length });
      })
      .join("") +
    (finished.length
      ? // Folded, count only, as the inbox folds what was answered.
        `<details class="cdn st" id="finished"><summary class="sec">${GROUP_TITLE.finished} <span class="n">${finished.length}</span></summary>` +
        `<div class="grp">${finished.map((row) => agentRow(row, now)).join("")}</div></details>`
      : "");
  return shell("/agents", session, "Agents", header, body);
}

/** The rows under the epic each is working for: what has an epic first, what names no issue last. */
function byEpic(rows: readonly AgentRow[], now: Date): string {
  // Groups in the order of their most recent call: the list arrives newest first.
  const groups = new Map<string, { epic: Linked | null; named: boolean; agents: AgentRow[] }>();
  for (const agent of rows) {
    const key = agent.epic ? `e${agent.epic.number}` : agent.workingOn === null ? "none" : "loose";
    const group = groups.get(key);
    if (group) group.agents.push(agent);
    else groups.set(key, { epic: agent.epic, named: agent.workingOn !== null, agents: [agent] });
  }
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
  return body || section("Agents", emptyRow("No agent is at work."), { count: 0 });
}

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
  /** The other sessions on the same issue in the same account, newest first: its plan session before its build. */
  earlier?: readonly WorkingAgent[];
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
      `<textarea class="ta" name="text" rows="3" data-send-keys required maxlength="${TEXT_MOST}" placeholder="Message ${escapeHtml(agent.label)}" aria-label="Message ${escapeHtml(agent.label)}">${escapeHtml(data.draft ?? "")}</textarea>` +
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
  const KIND_WORD: Record<AnyKind, string> = { plan: "Plan session", build: "Build session", test: "Test session", answer: "Answer session" };
  const earlier = data.earlier?.length
    ? section(
        "Before it on this work",
        data.earlier
          .map(
            (one) =>
              `<a class="r d" href="${agentHref(one)}">${stateSymbol(one)}<span class="fx el">${one.kind ? KIND_WORD[one.kind] : "Session"} · ${escapeHtml(stateWord(one))}</span>` +
              `<span class="fa sm">${escapeHtml(agoInline(one.lastSeenAt, now))}</span></a>`,
          )
          .join(""),
        { count: data.earlier.length },
      )
    : "";
  const work =
    (agent.work ? linkedRow(agent.work) : emptyRow(agent.workingOn === null ? "No issue named." : `The copy of GitHub has no #${agent.workingOn}.`)) +
    (agent.epic && agent.epic.number !== agent.work?.number ? linkedRow(agent.epic) : "") +
    (agent.pull && agent.pull.number !== agent.work?.number ? linkedRow(agent.pull) : "");
  const facts =
    `<dt>Connection</dt><dd>${account(agent.label)}</dd>` +
    `<dt>Acting for</dt><dd>${person(agent.login)}</dd>` +
    (agent.start === null ? "" : `<dt>Start</dt><dd>start ${agent.start}</dd>`) +
    (agent.ownPlan ? `<dt>Plan</dt><dd>plan ${agent.ownPlan.id}</dd>` : "") +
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
    kindMark("agents", `Agent in ${agent.label}`) +
    `<h1 class="two" title="${escapeHtml(workTitle(agent))}">${escapeHtml(workTitle(agent))}</h1>${agent.workingOn === null ? "" : `<span class="mono mu no">#${agent.workingOn}</span>`}<span class="fx"></span>${more}`;
  const body =
    `<div class="g21"><div class="stack">${talk}${calls}</div>` +
    `<div class="stack">${section("State", state)}${section("Working on", work)}${earlier}` +
    `<section class="st"><div class="sec">Details</div><div class="grp pad"><dl class="kv">${facts}</dl></div></section></div></div>`;
  return shell(`/agents/${agent.id}`, session, `${agent.label} · ${workTitle(agent)}`, header, body);
}
