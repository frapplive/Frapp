/**
 * The Hub's channel page over HTTP (#6866 step 1): reading a channel, and
 * the one form a signed-in person writes in it with. A message with
 * `@Claude` in it starts an answer in the writer's own Claude account
 * (starts.ts, kind `answer`); the agent replies under it with post_reply.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import { TEXT_MOST } from "../agent-talk.js";
import { audit } from "../audit.js";
import type { Db } from "../db.js";
import { NotValid } from "../github-act.js";
import { asksClaude, channelExists, markAnswer, postMessage, readChannel } from "../hub.js";
import type { Session } from "../sessions.js";
import { isLimited, NotStarted, type Account, type Starts } from "../starts.js";
import { channelPage, hubChannelPath } from "./hub-pages.js";
import type { Viewer } from "./pages.js";

export interface HubHost {
  db: Db;
  starts: Starts;
  now(): Date;
  send(response: ServerResponse, status: number, body: string): void;
  redirect(response: ServerResponse, location: string): void;
  requireCsrf(request: IncomingMessage, session: Session, limit?: number): Promise<URLSearchParams>;
}

/** A message is at most 4,000 characters, which form-encoded can be 9 bytes each (a 3-byte character, percent-encoded); this bounds what is read to find out. */
const MAX_MESSAGE_BYTES = 65_536;
/** The words on a message whose writer has no account the console can start. */
export const NO_ACCOUNT = "You have no Claude account the console can start yet. Settings → Starting agents.";

const CHANNEL_PATH = /^\/hub\/([a-z0-9][a-z0-9-]{0,39})$/;

/**
 * The account an `@Claude` runs in: the writer's own, the first that can be
 * started, is not at its usage limit (usage.ts) and whose task calls get_start
 * (`promptSeenAt`: a test or a versioned start proved it, whatever its version),
 * else the first that does and is not at its limit, else the first that can be
 * started (which is then refused with what to do). Null when they have none.
 */
export function answeringAccount(accounts: readonly Account[], who: { githubId: number }, now: Date): Account | null {
  const own = accounts.filter((account) => account.githubId === who.githubId && account.ready);
  const free = (account: Account) => account.promptSeenAt !== null && !isLimited(account, now);
  return own.find((account) => free(account) && account.room > 0) ?? own.find(free) ?? own[0] ?? null;
}

export function createHubRoutes(host: HubHost) {
  const { db, starts, now, send, redirect } = host;

  async function show(response: ServerResponse, session: Viewer, channel: string, status = 200, said: { problem?: string; draft?: string } = {}) {
    const threads = await readChannel(db, channel);
    const answers = await starts.forMessages(threads.filter((thread) => thread.answer?.startId != null).map((thread) => thread.id));
    send(response, status, channelPage(session, { channel, threads, answers, now: now(), ...said }));
  }

  /** Starts the answer to a message that asked `@Claude`, and records on the message what came of it. */
  async function ask(session: Session, id: number) {
    const account = answeringAccount(await starts.accounts(), session, now());
    if (!account) return markAnswer(db, id, { problem: NO_ACCOUNT });
    try {
      const started = await starts.start({ kind: "answer", issue: null, message: id, account: { githubId: account.githubId, label: account.label }, by: session });
      await markAnswer(db, id, { startId: started.id });
      await audit(db, "agent_started", session, { start: started.id, kind: "answer", message: id, account: started.account });
    } catch (error) {
      // The message is already kept, so it says what came of its @Claude whatever went wrong; an unexpected failure is then still a failure.
      await markAnswer(db, id, { problem: error instanceof NotStarted ? error.message : "The console could not start an answer. Ask again in a new message." });
      if (!(error instanceof NotStarted)) throw error;
    }
  }

  return {
    /** The Hub's channel pages and their form. True when the request was one of them and has been answered. */
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Viewer): Promise<boolean> {
      const named = CHANNEL_PATH.exec(url.pathname);
      if (!named) return false;
      const channel = named[1] as string;
      if (!channelExists(channel)) return false;
      if (request.method !== "POST") {
        await show(response, session, channel);
        return true;
      }
      const form = await host.requireCsrf(request, session, MAX_MESSAGE_BYTES);
      const typed = form.get("text") ?? "";
      let id: number;
      try {
        id = (await postMessage(db, { githubId: session.githubId, login: session.login }, { channel, text: typed }, now())).id;
      } catch (error) {
        if (!(error instanceof NotValid)) throw error;
        await show(response, session, channel, 422, { problem: error.message, draft: typed.slice(0, TEXT_MOST) });
        return true;
      }
      if (asksClaude(typed)) await ask(session, id);
      redirect(response, `${hubChannelPath(channel)}#m${id}`);
      return true;
    },
  };
}
