/**
 * The HTTP around the pages in agent-view-pages.ts: the Agents page, one
 * agent's page, the form a person writes to an agent with, and what an
 * issue's page is told about the agents and notes on it.
 */

import { connectedUsage } from "../usage.js";
import type { IncomingMessage, ServerResponse } from "node:http";

import { calls } from "../call-log.js";
import { agentById, agentsAtWork, agentsOn, conversation, notes, sameWork, sendMessage, type WorkingAgent } from "../agent-talk.js";
import { audit } from "../audit.js";
import type { Db } from "../db.js";
import { NotValid } from "../github-act.js";
import type { Session } from "../sessions.js";
import { underEpic, type Item } from "../work.js";
import { agentHref, agentsPage, agentViewPage, notesSection } from "./agent-view-pages.js";
import { cardSection } from "./card-pages.js";
import type { Cards } from "../cards.js";
import type { ConsoleConfig } from "../config.js";
import { personFor } from "../home.js";
import { done, refusedFor } from "./notice.js";
import type { Viewer } from "./pages.js";

/** What these pages need of the server they sit in. */
interface ViewHost {
  config: Pick<ConsoleConfig, "allowlist">;
  db: Db;
  cards: Pick<Cards, "get">;
  now(): Date;
  send(response: ServerResponse, status: number, body: string): void;
  redirect(response: ServerResponse, location: string): void;
  requireCsrf(request: IncomingMessage, session: Session, limit?: number): Promise<URLSearchParams>;
}

/** The newest calls shown on an agent's page; the rest are in the log. */
const CALLS_SHOWN = 15;
const NOTES_SHOWN = 30;
/** Room for the longest message in a form, percent-encoded, and the form's token. */
const MAX_MESSAGE_FORM_BYTES = 64 * 1024;

/**
 * The agents and the notes on an issue, for its page: for an epic, on
 * everything under it. The agents are handed over as they are, for the
 * issue's one Agents section (start-pages.ts `issueAgents`), which also
 * holds what was started on it; the notes are drawn.
 */
export async function itemTalk(db: Db, found: Item, now: Date): Promise<{ agents: WorkingAgent[]; notes: string }> {
  if (found.isPull) return { agents: [], notes: "" };
  const numbers = found.children.length > 0 ? await underEpic(db, found.number) : [found.number];
  const [agents, written] = await Promise.all([agentsOn(db, numbers, now), notes(db, { issues: numbers }, NOTES_SHOWN)]);
  return { agents, notes: notesSection(written, now, numbers.length > 1) };
}

/** How long the Agents page reuses the accounts' usage: it re-renders on every agent call, and the numbers are read by the day. */
const USAGE_FRESH_MS = 30_000;

export function createAgentViews(host: ViewHost) {
  const { db, now, send } = host;
  let usageRead: { at: number; rows: Awaited<ReturnType<typeof connectedUsage>> } | null = null;
  const usageNow = async () => {
    const at = now().getTime();
    if (usageRead && at - usageRead.at >= 0 && at - usageRead.at < USAGE_FRESH_MS) return usageRead.rows;
    usageRead = { at, rows: await connectedUsage(db, now()) };
    return usageRead.rows;
  };

  async function view(response: ServerResponse, session: Session, id: string, status: number, said: { problem?: string; draft?: string } = {}): Promise<boolean> {
    const agent = await agentById(db, id, now());
    if (!agent) return false;
    const [written, messages, called, earlier] = await Promise.all([
      notes(db, { session: agent.id }, NOTES_SHOWN),
      conversation(db, agent.id),
      calls(db, { session: agent.id }, { limit: CALLS_SHOWN }),
      sameWork(db, agent, now()),
    ]);
    const { problem, ...typed } = said;
    // Its plan's card, while that still waits for a yes (#7187): the plan's words and the choices, answered here.
    const open = agent.planWaiting?.card ? await host.cards.get(agent.planWaiting.card) : null;
    const card = open?.state === "open" ? cardSection(open, { session, person: personFor(host.config, session), now: now(), back: agentHref(agent) }) : undefined;
    // What was not sent is said in the frame's notice line (notice.ts); what was typed stays in the box.
    const viewer: Viewer = refusedFor(session, problem);
    send(response, status, agentViewPage(viewer, { agent, notes: written, messages, calls: called, earlier, now: now(), ...typed, ...(card ? { card } : {}) }));
    return true;
  }

  return {
    /** An agent's page drawn again with what was not done in its notice line: a card answered on it was refused (#7187). False when there is no such agent. */
    showAgent: (response: ServerResponse, session: Session, id: string, status: number, problem: string) => view(response, session, id, status, { problem }),
    /** True when the request was for one of these pages and has been answered. */
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      const posting = request.method === "POST";
      if (path === "/agents" && !posting) {
        const view = url.searchParams.get("view") === "epic" ? "epic" : "groups";
        const [agents, usage] = await Promise.all([agentsAtWork(db, now()), usageNow()]);
        send(response, 200, agentsPage(session, agents, now(), view, usage));
        return true;
      }
      const one = /^\/agents\/([A-Za-z0-9_-]{43})(\/message)?$/.exec(path);
      if (!one) return false;
      const id = one[1] as string;
      if (!one[2]) return !posting && view(response, session, id, 200);
      if (!posting) return false;
      const form = await host.requireCsrf(request, session, MAX_MESSAGE_FORM_BYTES);
      const agent = await agentById(db, id, now());
      if (!agent) return false;
      const text = form.get("text") ?? "";
      try {
        // The same act the send_message tool makes, from a person: the agent is handed it with its next call.
        await sendMessage(db, { login: session.login, connectionId: null, label: null, sessionId: null }, { session: agent.id }, { text, about: agent.workingOn }, now());
      } catch (error) {
        if (error instanceof NotValid) return view(response, session, id, 422, { problem: error.message, draft: text.slice(0, 8_000) });
        throw error;
      }
      // Who wrote to which agent, about which issue: never what was written.
      await audit(db, "agent_message_sent", session, { to: agent.label, ...(agent.workingOn === null ? {} : { issue: agent.workingOn }) });
      host.redirect(response, done(`${agentHref(agent)}#talk`, "message_sent"));
      return true;
    },
  };
}
