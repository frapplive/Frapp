/**
 * The routes for starting agents (src/starts.ts): Settings, Starting agents,
 * the form that stores an account's start address, and the Start control on
 * an issue's page. Every one needs a signed-in person, and every change
 * checks the form's token first.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import { audit } from "../audit.js";
import type { Db } from "../db.js";
import type { Session } from "../sessions.js";
import { NotStarted, notStartable, START_KINDS, type StartKind, type Starts } from "../starts.js";
import { item as readItem, type Item } from "../work.js";
import { ACCOUNTS_PATH, ADDRESS_PATH, accountsPage, addressPage, issueAgents } from "./start-pages.js";

export interface StartHost {
  db: Db;
  starts: Starts;
  now(): Date;
  send(response: ServerResponse, status: number, body: string): void;
  redirect(response: ServerResponse, location: string): void;
  requireCsrf(request: IncomingMessage, session: Session): Promise<URLSearchParams>;
  /** Shows an issue's page with a sentence saying what was not done. */
  showIssue(response: ServerResponse, session: Session, status: number, found: Item, problem: string): Promise<void>;
}

const isKind = (value: string): value is StartKind => (START_KINDS as readonly string[]).includes(value);

export function createStartRoutes(host: StartHost) {
  const { db, starts, now, send, redirect } = host;

  /** One of this person's own open connections, by name; a start address is stored for nothing else. */
  const ownAccount = async (session: Session, label: string) => {
    const { rows } = await db.query<{ label: string }>("select label from console.agent_connections where github_id = $1 and label = $2 and revoked_at is null limit 1", [session.githubId, label]);
    return rows[0] ?? null;
  };
  const showAccounts = async (response: ServerResponse, session: Session, status: number, problem?: string) => {
    const [accounts, made] = await Promise.all([starts.accounts(), starts.recent()]);
    send(response, status, accountsPage(session, { accounts, starts: made, canStore: starts.canStore(), now: now(), ...(problem ? { problem } : {}) }));
  };

  return {
    /** The part of an issue's page about agents. */
    async forIssue(session: Session, found: Item): Promise<string> {
      const [accounts, made, plan] = await Promise.all([starts.accounts(), starts.forIssue(found.number), starts.planFor(found.number)]);
      return issueAgents(session, found.number, { refusal: notStartable(found), accounts, starts: made, plan }, now());
    },

    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      const posting = request.method === "POST";

      if (path === ACCOUNTS_PATH && !posting) {
        await showAccounts(response, session, 200);
        return true;
      }
      if (path === ADDRESS_PATH && !posting) {
        const account = await ownAccount(session, url.searchParams.get("label") ?? "");
        if (!account) redirect(response, ACCOUNTS_PATH);
        else send(response, 200, addressPage(session, account.label));
        return true;
      }
      if (path === ADDRESS_PATH && posting) {
        const form = await host.requireCsrf(request, session);
        const label = form.get("label") ?? "";
        const typedUrl = (form.get("url") ?? "").trim();
        try {
          await starts.setAddress(session, label, typedUrl, (form.get("token") ?? "").trim());
        } catch (error) {
          if (!(error instanceof NotStarted)) throw error;
          const account = await ownAccount(session, label);
          if (!account) redirect(response, ACCOUNTS_PATH);
          // The address comes back for another try; the token never does.
          else send(response, 400, addressPage(session, account.label, { url: typedUrl.slice(0, 200), problem: error.message }));
          return true;
        }
        await audit(db, "agent_start_address_set", session, { account: label });
        redirect(response, ACCOUNTS_PATH);
        return true;
      }
      if (path === `${ACCOUNTS_PATH}/remove` && posting) {
        const form = await host.requireCsrf(request, session);
        const label = form.get("label") ?? "";
        if (await starts.removeAddress(session, label)) await audit(db, "agent_start_address_removed", session, { account: label });
        redirect(response, ACCOUNTS_PATH);
        return true;
      }
      if (path === `${ACCOUNTS_PATH}/test` && posting) {
        const form = await host.requireCsrf(request, session);
        const label = form.get("label") ?? "";
        try {
          const started = await starts.start({ kind: "test", issue: null, account: { githubId: session.githubId, label }, by: session });
          await audit(db, "agent_started", session, { start: started.id, kind: "test", account: started.account });
        } catch (error) {
          if (!(error instanceof NotStarted)) throw error;
          // A start that Anthropic refused is on the page as a row. One the console refused has no row, so the page says why.
          if (!error.failed) {
            await showAccounts(response, session, 409, error.message);
            return true;
          }
        }
        redirect(response, ACCOUNTS_PATH);
        return true;
      }

      const starting = /^\/work\/issues\/(\d{1,9})\/start$/.exec(path);
      if (!starting || !posting) return false;
      const form = await host.requireCsrf(request, session);
      const found = await readItem(db, Number(starting[1]));
      if (!found || found.isPull) return false;
      const kind = form.get("kind") ?? "";
      const named = /^(\d{1,12}):(.{1,40})$/.exec(form.get("account") ?? "");
      const plan = /^\d{1,12}$/.test(form.get("plan") ?? "") ? Number(form.get("plan")) : null;
      try {
        if (!isKind(kind)) throw new NotStarted("That is not a kind of start.");
        const refusal = notStartable(found);
        if (refusal) throw new NotStarted(refusal);
        const started = await starts.start({ kind, issue: found.number, account: named ? { githubId: Number(named[1]), label: named[2] ?? "" } : null, by: session, plan: kind === "build" ? plan : null });
        await audit(db, "agent_started", session, { start: started.id, kind, issue: found.number, account: started.account });
      } catch (error) {
        if (!(error instanceof NotStarted)) throw error;
        await host.showIssue(response, session, error.failed ? 502 : 409, found, error.message);
        return true;
      }
      redirect(response, `/work/issues/${found.number}`);
      return true;
    },
  };
}
