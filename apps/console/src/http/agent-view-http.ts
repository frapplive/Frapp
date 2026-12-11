/**
 * The HTTP behind the React Agents pages (#7402, web/pages/agents.tsx): the
 * Agents read, one agent's read, the message a person writes to an agent,
 * and what an issue's server page is told about the agents and notes on it.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import { calls } from "../call-log.js";
import { agentById, agentsAtWork, agentsOn, conversation, notes, sameWork, sendMessage, type WorkingAgent } from "../agent-talk.js";
import { audit } from "../audit.js";
import type { Cards } from "../cards.js";
import type { ConsoleConfig } from "../config.js";
import type { Db } from "../db.js";
import { NotValid } from "../github-act.js";
import { personFor, type Person } from "../home.js";
import type { Session } from "../sessions.js";
import { underEpic, type Item } from "../work.js";
import { agentRead, agentsRead, agentsView, type MessageAnswer, type Read } from "../../web/routes.js";
import { agentData, agentsAtWorkData } from "./agents-data.js";
import { notesSection } from "./issue-agents.js";
import { NOTICES } from "./notice.js";

/** What these reads need of the server they sit in. */
interface ViewHost {
  config: Pick<ConsoleConfig, "allowlist">;
  db: Db;
  cards: Pick<Cards, "get">;
  now(): Date;
  requireCsrf(request: IncomingMessage, session: Session, limit?: number): Promise<URLSearchParams>;
  json(response: ServerResponse, status: number, body: unknown, headers?: Record<string, string>): void;
  /** A JSON read kept until what it shows changes, answered 304 when the browser already holds it (server.ts `keptJson`). */
  keptJson(request: IncomingMessage, response: ServerResponse, read: Read, person: string, body: () => Promise<unknown>): Promise<void>;
}

/** The newest calls shown on an agent's page; the rest are in the log. */
const CALLS_SHOWN = 15;
const NOTES_SHOWN = 30;
/** Room for the longest message in a form, percent-encoded, and the form's token. */
const MAX_MESSAGE_FORM_BYTES = 64 * 1024;
const AGENT_JSON = /^\/agents\/([A-Za-z0-9_-]{43})\.json$/;
const AGENT_MESSAGE = /^\/agents\/([A-Za-z0-9_-]{43})\/message$/;

/**
 * The agents and the notes on an issue, for its server page: for an epic, on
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

/** What no read finds: the page says "No such agent". */
class Missing extends Error {}

export function createAgentViews(host: ViewHost) {
  const { db, now } = host;

  /** One agent's page. Throws `Missing` when the console knows no such session. */
  async function readAgent(id: string, reader: Pick<Person, "githubId" | "owner">) {
    // What is read by the session's id alone goes out beside the session itself (#7665): a round trip fewer. A session
    // the console does not know reads nothing more, and those three answers are dropped. An id no session could have reads nothing.
    if (!/^[A-Za-z0-9_-]{43}$/.test(id)) throw new Missing();
    const byId = Promise.all([notes(db, { session: id }, NOTES_SHOWN), conversation(db, id), calls(db, { session: id }, { limit: CALLS_SHOWN })]);
    byId.catch(() => null);
    const agent = await agentById(db, id, now());
    if (!agent) throw new Missing();
    // Its plan's card, while that still waits for a yes (#7187): the plan's words and the choices, answered there. Who
    // may answer is Work's rule (cards.ts `mayAnswer`): anyone else is told who answers it, so the read is kept per person.
    const [[written, messages, called], earlier, card] = await Promise.all([byId, sameWork(db, agent, now()), agent.planWaiting?.card ? host.cards.get(agent.planWaiting.card) : null]);
    return agentData({
      agent,
      notes: written,
      messages,
      calls: called,
      earlier,
      card,
      reader,
      now: now(),
    });
  }

  return {
    /** True when the request was for one of these reads or the message form, and has been answered. */
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      const posting = request.method === "POST";
      if (path === "/agents.json" && !posting) {
        const view = agentsView(url.searchParams.get("view"));
        // A plan's row leads to its card for a reader who may answer it, to the agent's page for anyone else (#7385): kept per person.
        const reader = personFor(host.config, session);
        await host.keptJson(request, response, agentsRead(url.searchParams), `${reader.githubId}:${reader.owner}`, async () => agentsAtWorkData(await agentsAtWork(db, now()), now(), view, reader));
        return true;
      }
      const reading = AGENT_JSON.exec(path);
      if (reading && !posting) {
        const id = reading[1] as string;
        const person = personFor(host.config, session);
        try {
          await host.keptJson(request, response, agentRead(url.searchParams, `/agents/${id}`), `${person.githubId}:${person.owner}`, () => readAgent(id, person));
        } catch (error) {
          if (!(error instanceof Missing)) throw error;
          host.json(response, 404, { problem: "No such agent." });
        }
        return true;
      }
      const writing = AGENT_MESSAGE.exec(path);
      if (!writing || !posting) return false;
      const form = await host.requireCsrf(request, session, MAX_MESSAGE_FORM_BYTES);
      const agent = await agentById(db, writing[1] as string, now());
      if (!agent) {
        host.json(response, 404, {
          problem: "No such agent.",
        } satisfies MessageAnswer);
        return true;
      }
      try {
        // The same act the send_message tool makes, from a person: the agent is handed it with its next call.
        await sendMessage(
          db,
          {
            login: session.login,
            connectionId: null,
            label: null,
            sessionId: null,
          },
          { session: agent.id },
          { text: form.get("text") ?? "", about: agent.workingOn },
          now(),
        );
      } catch (error) {
        if (!(error instanceof NotValid)) throw error;
        host.json(response, 422, {
          problem: error.message,
        } satisfies MessageAnswer);
        return true;
      }
      // Who wrote to which agent, about which issue: never what was written.
      await audit(db, "agent_message_sent", session, {
        to: agent.label,
        ...(agent.workingOn === null ? {} : { issue: agent.workingOn }),
      });
      // 201 with where it went keeps the form's one-time value (once.ts `outcomeOf`): the same press received again sends
      // nothing, and is told `{again}` (server.ts).
      host.json(response, 201, { notice: NOTICES.message_sent.done } satisfies MessageAnswer, { Location: `/agents/${agent.id}#talk` });
      return true;
    },
  };
}
