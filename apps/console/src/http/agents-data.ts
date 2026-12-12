/**
 * What the React Agents page and each agent's page read (#7402,
 * web/pages/agents.tsx): the agents at work, grouped by what needs to happen
 * next or by epic, and one agent with what it said and did. Every word a row
 * shows is made here, so no state word is typed in the browser.
 *
 * An agent's page is a view, not a link into Claude. A session's link opens
 * only for the Claude account that owns it, and the person looking is
 * usually signed in to another, so the console shows what the agent told it
 * and did. A person writes to the agent from there; the agent is handed the
 * message with its next call.
 */

import { OUTCOME_SYMBOL, OUTCOME_WORD, type Call } from "../call-log.js";
import type { Card } from "../cards.js";
import type { Person } from "../home.js";
import { rowsOf, TEXT_MOST, workTitle, type AgentRow, type Message, type Note, type NoteKind, type WorkingAgent } from "../agent-talk.js";
import { SESSION_STATES, START_WORD, type SessionState } from "../facts.js";
import type { AnyKind } from "../starts.js";
import { hrefOf, type Linked } from "../work.js";
import { agentHref, gatewayHref, type AgentData, type AgentsAtWorkData, type AgentsGroup, type AgentsRow, type AgentsView, type AgentTalk } from "../../web/routes.js";
import { cardHref, cardView } from "./card-data.js";
import { markdown } from "./markdown.js";
import { ago, agoInline, startLead, writtenDate } from "./pages.js";
import { symbolOf, wordOf } from "./work-pages.js";

export const NOTE_WORD: Record<NoteKind, string> = {
  progress: "Progress",
  question: "Question",
  finding: "Finding",
  handoff: "Handoff",
};
const KIND_WORD: Record<AnyKind, string> = {
  plan: "Plan session",
  build: "Build session",
  test: "Test session",
  answer: "Answer session",
  chore: "Fix session",
  investigate: "Investigate session",
  resume: "Resume session",
  job: "Job session",
  review: "Review session",
};
const GROUP_TITLE: Record<SessionState, string> = {
  waiting_on_you: START_WORD.waiting_on_you,
  working: START_WORD.working,
  stuck: START_WORD.stuck,
  finished: `${START_WORD.finished} today`,
};
const GROUP_EMPTY: Record<Exclude<SessionState, "finished">, string> = {
  waiting_on_you: "Nothing waits on a person.",
  working: "No agent is working.",
  stuck: "None.",
};

/** Where an agent's calls are read in the log. */
export const callsHref = (agent: Pick<WorkingAgent, "id">) => gatewayHref({}, { session: agent.id });

/**
 * Where a row opens: a plan waiting for a yes opens its row on the Work page, where it is reviewed (#7420), for a reader who
 * may answer it; for anyone else, and for anything else, the agent's page, which draws the card read-only (#7385).
 */
export const rowHref = (agent: WorkingAgent, reader: Reader) =>
  agent.planWaiting?.card && agent.workingOn !== null
    ? cardHref({ id: agent.planWaiting.card, issue: agent.workingOn, onIssueRow: true, byGithubId: agent.githubId }, reader, agentHref(agent.id))
    : agentHref(agent.id);

/** Who reads the Agents page: whether they may answer a plan decides where its row leads. */
type Reader = { githubId: number; owner: boolean };

/** One row: its work, its account, the sentence for its state, its stages, for whom, and its last call. */
export function agentsRow(agent: WorkingAgent & Partial<Pick<AgentRow, "stages">>, reader: Reader, now: Date): AgentsRow {
  return {
    id: agent.id,
    href: rowHref(agent, reader),
    title: workTitle(agent),
    named: agent.workingOn !== null,
    number: agent.workingOn,
    detail: [agent.label, ...(agent.depth === "deep" ? ["Deep"] : []), `${startLead(agent)}${agent.summary.words}`, ...(agent.stages ? [agent.stages] : []), `for ${agent.login}`, `last call ${agoInline(agent.lastSeenAt, now)}`].join(" · "),
    symbol: agent.summary.symbol,
    words: agent.summary.words,
  };
}

const group = (key: string, title: string, rows: readonly AgentsRow[], more: Partial<Pick<AgentsGroup, "empty" | "folded" | "link">> = {}): AgentsGroup => ({
  key,
  title,
  rows,
  empty: more.empty ?? null,
  folded: more.folded ?? false,
  link: more.link ?? null,
});

/**
 * The Agents page. It answers "what is happening" first: one row per issue in each account (agent-talk.ts `rowsOf`),
 * grouped by what needs to happen next (facts.ts `SESSION_STATES`): what needs a person, what is working, what is stuck
 * (left out when nothing is), and, folded, what finished. "By epic" is the second view: the same rows that are not
 * finished, under the epic each is working for.
 */
export function agentsAtWorkData(agents: readonly WorkingAgent[], now: Date, view: AgentsView, reader: Reader): AgentsAtWorkData {
  const rows = rowsOf(agents);
  if (view === "epic")
    return {
      view,
      groups: byEpic(
        rows.filter((row) => !row.summary.finished),
        reader,
        now,
      ),
    };
  const groups = SESSION_STATES.flatMap((state) => {
    const of = rows.filter((row) => row.summary.now === state).map((row) => agentsRow(row, reader, now));
    if (state === "finished") return of.length ? [group(state, GROUP_TITLE.finished, of, { folded: true })] : [];
    if (state === "stuck" && of.length === 0) return [];
    return [group(state, GROUP_TITLE[state], of, { empty: GROUP_EMPTY[state] })];
  });
  return { view, groups };
}

/** The rows under the epic each is working for: what has an epic first, what names no issue last. */
function byEpic(rows: readonly AgentRow[], reader: Reader, now: Date): AgentsGroup[] {
  // Groups in the order of their most recent call: the list arrives newest first.
  const groups = new Map<string, { epic: Linked | null; named: boolean; rows: AgentsRow[] }>();
  for (const agent of rows) {
    const key = agent.epic ? `e${agent.epic.number}` : agent.workingOn === null ? "none" : "loose";
    const found = groups.get(key);
    if (found) found.rows.push(agentsRow(agent, reader, now));
    else
      groups.set(key, {
        epic: agent.epic,
        named: agent.workingOn !== null,
        rows: [agentsRow(agent, reader, now)],
      });
  }
  const order = (key: string) => (key === "none" ? 2 : key === "loose" ? 1 : 0);
  const drawn = [...groups.entries()]
    .sort(([a], [b]) => order(a) - order(b))
    .map(([key, one]) =>
      group(key, one.epic ? one.epic.title : one.named ? "Not under an epic" : "No issue named", one.rows, one.epic ? { link: { label: "Open the epic", href: hrefOf(one.epic) } } : {}),
    );
  return drawn.length ? drawn : [group("none", "Agents", [], { empty: "No agent is at work." })];
}

const issueLink = (number: number) => ({
  number,
  href: hrefOf({ isPull: false, number }),
});

const noteTalk = (note: Note, agent: WorkingAgent, now: Date): AgentTalk => ({
  key: `note-${note.id}`,
  at: note.at.toISOString(),
  by: note.label ?? note.login,
  chip: NOTE_WORD[note.kind],
  issue: note.issue !== agent.workingOn ? issueLink(note.issue) : null,
  heard: null,
  when: ago(note.at, now),
  html: markdown(note.text),
});

/** Who a message went to, from where this agent stands; and, for one to it, whether its next call has handed it over. */
function messageTalk(message: Message, agent: WorkingAgent, now: Date): AgentTalk {
  const mine = message.fromSessionId === agent.id;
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
  return {
    key: `message-${message.id}`,
    at: message.at.toISOString(),
    by: message.fromLabel ?? message.fromLogin,
    chip: to,
    issue: null,
    heard: mine
      ? null
      : message.readAt
        ? {
            symbol: "ok",
            word: `Handed over ${agoInline(message.readAt, now)}`,
          }
        : { symbol: "wt", word: "Waits for its next call" },
    when: ago(message.at, now),
    html: markdown(message.text),
  };
}

const linkedRow = (linked: Linked) => ({
  number: linked.number,
  title: linked.title,
  href: hrefOf(linked),
  symbol: symbolOf(linked),
  word: wordOf(linked),
});

export interface AgentPageReads {
  agent: WorkingAgent;
  notes: readonly Note[];
  messages: readonly Message[];
  calls: { total: number; rows: readonly Call[] };
  /** The other sessions on the same issue in the same account, newest first: its plan session before its build. */
  earlier: readonly WorkingAgent[];
  /** Its plan's card, while that waits for a yes (#7187). */
  card: Card | null;
  /** Who reads the page: whether they may answer its card (cards.ts `mayAnswer`). */
  reader: Pick<Person, "githubId" | "owner">;
  now: Date;
}

/** One agent's page: its plan's card, one thread of notes and messages, its calls, its state, its work and its details. */
export function agentData({ agent, notes, messages, calls, earlier, card, reader, now }: AgentPageReads): AgentData {
  // One thread, oldest first, so the newest sits above the box a person writes in.
  const thread = [...notes.map((note) => noteTalk(note, agent, now)), ...messages.map((message) => messageTalk(message, agent, now))].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const work = [
    ...(agent.work ? [linkedRow(agent.work)] : []),
    ...(agent.epic && agent.epic.number !== agent.work?.number ? [linkedRow(agent.epic)] : []),
    ...(agent.pull && agent.pull.number !== agent.work?.number ? [linkedRow(agent.pull)] : []),
  ];
  const detail = (label: string, value: string, mono = false) => ({
    label,
    value,
    mono,
  });
  return {
    id: agent.id,
    title: workTitle(agent),
    number: agent.workingOn,
    account: agent.label,
    sessionLink: agent.sessionLink,
    callsHref: callsHref(agent),
    card: card?.state === "open" ? cardView(card, reader) : null,
    thread,
    textMost: TEXT_MOST,
    calls: {
      total: calls.total,
      link: calls.total > calls.rows.length ? "All of them" : "In the log",
      rows: calls.rows.map((call) => {
        const about = call.target ?? call.workingOn;
        return {
          id: call.id,
          symbol: OUTCOME_SYMBOL[call.outcome],
          word: OUTCOME_WORD[call.outcome],
          tool: call.tool ?? call.method,
          about: about === null ? null : issueLink(about),
          when: ago(call.at, now),
        };
      }),
    },
    state: {
      symbol: agent.summary.symbol,
      words: agent.summary.words,
      lastCall: `Last call ${agoInline(agent.lastSeenAt, now)}`,
    },
    work,
    workEmpty: agent.work ? null : agent.workingOn === null ? "No issue named." : `The copy of GitHub has no #${agent.workingOn}.`,
    earlier: earlier.map((one) => ({
      id: one.id,
      href: agentHref(one.id),
      symbol: one.summary.symbol,
      words: `${one.kind ? KIND_WORD[one.kind] : "Session"} · ${one.summary.words}`,
      when: agoInline(one.lastSeenAt, now),
    })),
    details: [
      detail("Connection", agent.label),
      detail("Acting for", agent.login),
      ...(agent.start === null ? [] : [detail("Start", `start ${agent.start}${agent.depth === "deep" ? " · deep task" : ""}`)]),
      ...(agent.ownPlan ? [detail("Plan", `plan ${agent.ownPlan.id}`)] : []),
      ...(agent.branch ? [detail("Branch", agent.branch, true)] : []),
      ...(agent.checkedInAt ? [detail("Checked in", ago(agent.checkedInAt, now))] : []),
      detail("Started", writtenDate(agent.startedAt)),
      ...(agent.clientName ? [detail("Client", agent.clientName)] : []),
    ],
  };
}
