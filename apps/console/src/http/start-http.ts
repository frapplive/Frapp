/**
 * The routes for starting agents (src/starts.ts): Settings, Starting agents,
 * the setup that opens over it for one account, and the Start control on an
 * issue's page. Every one needs a signed-in person, and every change checks
 * the form's token first.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import type { WorkingAgent } from "../agent-talk.js";

import { audit } from "../audit.js";
import type { Db } from "../db.js";
import type { Session } from "../sessions.js";
import { isLimited, NotStarted, notStartable, START_KINDS, type StartKind, type Starts } from "../starts.js";
import { item as readItem, type Item } from "../work.js";
import { openGaps, reachOf, readKnown, startWarnings, startWords } from "../gaps.js";
import { accountUsage, clearLimit, markLimit } from "../usage.js";
import { LIMIT_CLEAR_PATH, LIMIT_HOURS, LIMIT_PATH } from "./usage-pages.js";
import { ACCOUNTS_PATH, ADDRESS_PATH, SETUP_PATH, accountsPage, isSetupStep, issueAgents, setupDialog, setupHref, type SetupStep } from "./start-pages.js";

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

  /** Starting agents, with one account's setup open over it when `setup` names one of this person's own. */
  const showAccounts = async (response: ServerResponse, session: Session, status: number, shown: { problem?: string; setup?: { label: string; step?: SetupStep; typedUrl?: string; problem?: string } } = {}) => {
    const setup = shown.setup;
    // The setup's last step shows this person's newest test in that account; asked beside the page's own reads.
    const [accounts, made, lastTest, gaps, reach, usage] = await Promise.all([
      starts.accounts(),
      starts.recent(),
      setup ? starts.lastTest(session, setup.label) : null,
      openGaps(db),
      reachOf(db),
      accountUsage(db, now()),
    ]);
    const canStore = starts.canStore();
    const account = setup ? accounts.find((one) => one.githubId === session.githubId && one.label === setup.label) : undefined;
    // An account that is not this person's opens no setup. What was refused there is still said, on the page.
    if (setup && !account && !setup.problem) return redirect(response, ACCOUNTS_PATH);
    const problem = shown.problem ?? (account ? undefined : setup?.problem);
    const over =
      setup && account
        ? setupDialog(session, {
            label: account.label,
            // Opened with no step named, it starts where this account is: at the test once an address is stored.
            step: setup.step ?? (account.ready ? 4 : 1),
            ready: account.ready,
            canStore,
            lastTest,
            now: now(),
            ...(setup.typedUrl ? { typedUrl: setup.typedUrl } : {}),
            ...(setup.problem ? { problem: setup.problem } : {}),
          })
        : "";
    send(response, status, accountsPage(session, { accounts, starts: made, canStore, now: now(), gaps, reach, usage, ...(problem ? { problem } : {}) }, over));
  };

  return {
    /** The part of an issue's page about agents. */
    async forIssue(session: Session, found: Item, agents: readonly WorkingAgent[] = []): Promise<string> {
      const [accounts, made, plan] = await Promise.all([starts.accounts(), starts.forIssue(found.number), starts.planFor(found.number)]);
      const refusal = notStartable(found);
      // Before a press, what each account that could be started is said to lack for this issue (gaps.ts). A warning, never a refusal:
      // read once for every account, and a failure to read it shows the page without it.
      const ready = accounts.filter((account) => account.ready && !isLimited(account, now()));
      const warnings =
        refusal || !ready.length
          ? []
          : await Promise.all([readKnown(db), plan ? starts.plan(plan.id) : null])
              .then(([known, text]) => ready.flatMap((account) => startWarnings(known, account, found.number, startWords(found, text?.body ?? null))))
              .catch(() => [] as string[]);
      return issueAgents(session, found.number, { refusal, accounts, starts: made, plan, agents, warnings }, now());
    },

    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      const posting = request.method === "POST";

      if (path === ACCOUNTS_PATH && !posting) {
        await showAccounts(response, session, 200);
        return true;
      }
      if (path === SETUP_PATH && !posting) {
        const step = Number(url.searchParams.get("step") ?? "");
        await showAccounts(response, session, 200, { setup: { label: url.searchParams.get("label") ?? "", ...(isSetupStep(step) ? { step } : {}) } });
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
          // The address comes back for another try; the token never does.
          await showAccounts(response, session, 400, { setup: { label, step: 3, typedUrl: typedUrl.slice(0, 200), problem: error.message } });
          return true;
        }
        await audit(db, "agent_start_address_set", session, { account: label });
        // Saved from the setup, which goes on to its last step: the test.
        redirect(response, setupHref(label, 4));
        return true;
      }
      if (path === `${ACCOUNTS_PATH}/remove` && posting) {
        const form = await host.requireCsrf(request, session);
        const label = form.get("label") ?? "";
        if (await starts.removeAddress(session, label)) await audit(db, "agent_start_address_removed", session, { account: label });
        redirect(response, ACCOUNTS_PATH);
        return true;
      }
      if ((path === LIMIT_PATH || path === LIMIT_CLEAR_PATH) && posting) {
        const form = await host.requireCsrf(request, session);
        const label = form.get("label") ?? "";
        // A person marks only their own account: one of their open connections, by name.
        const own = (await starts.accounts()).find((account) => account.githubId === session.githubId && account.label === label);
        if (!own) {
          await showAccounts(response, session, 403, { problem: "That is not one of your connected Claude accounts." });
          return true;
        }
        if (path === LIMIT_CLEAR_PATH) {
          if (await clearLimit(db, own, session.login, now())) await audit(db, "account_limit_cleared", session, { account: label });
        } else {
          const hours = Number(form.get("hours") ?? "");
          if (!(LIMIT_HOURS as readonly number[]).includes(hours)) {
            await showAccounts(response, session, 400, { problem: "Pick how long the account is at its limit." });
            return true;
          }
          await markLimit(db, own, { until: new Date(now().getTime() + hours * 3_600_000), by: session.login, byAgent: false }, now());
          await audit(db, "account_limit_marked", session, { account: label, hours });
        }
        redirect(response, ACCOUNTS_PATH);
        return true;
      }
      if (path === `${ACCOUNTS_PATH}/test` && posting) {
        const form = await host.requireCsrf(request, session);
        const label = form.get("label") ?? "";
        // Asked from the setup's last step, the answer is shown there.
        const fromSetup = form.get("from") === "setup";
        try {
          const started = await starts.start({ kind: "test", issue: null, account: { githubId: session.githubId, label }, by: session });
          await audit(db, "agent_started", session, { start: started.id, kind: "test", account: started.account });
        } catch (error) {
          if (!(error instanceof NotStarted)) throw error;
          // A start that Anthropic refused is on the page as a row. One the console refused has no row, so the page says why.
          if (!error.failed) {
            await showAccounts(response, session, 409, fromSetup ? { setup: { label, step: 4, problem: error.message } } : { problem: error.message });
            return true;
          }
        }
        redirect(response, fromSetup ? setupHref(label, 4) : ACCOUNTS_PATH);
        return true;
      }

      // A page opened before the addresses moved (#6861) still sends to the old one.
      const starting = /^(?:\/work)?\/issues\/(\d{1,9})\/start$/.exec(path);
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
      redirect(response, `/issues/${found.number}`);
      return true;
    },
  };
}
