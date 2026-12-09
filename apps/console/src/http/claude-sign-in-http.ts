/**
 * Step 0 of #7467: a person signs a Claude account in to the official CLI on
 * the console's machine, from the console, and checks what that gives: who is
 * signed in, whether the token renews without spending usage, and the usage
 * meter (src/claude-cli.ts). Each person signs in their own accounts, the
 * ones connected under their GitHub account, from wherever they are signed in
 * to Claude; the owner sees and signs in every account (Paul, 2026-12-09:
 * Shawn signs his in from his own computer). The token is never
 * shown: the page says the account's email, the token's expiry before and
 * after the check, its scopes and the meter's limits.
 *
 * This is the proof the meter is built on. The Connect usage step on each
 * account's row (#7467 step 2) replaces this page, with the console's usual
 * frame, notices and a way to remove a stored sign-in; this page has none.
 */

import type { IncomingMessage, ServerResponse } from "node:http";

import { audit } from "../audit.js";
import { CliProblem, type Check, type Cli } from "../claude-cli.js";
import type { Db } from "../db.js";
import type { Session } from "../sessions.js";
import type { Account } from "../starts.js";
import { door, escapeHtml, post } from "./pages.js";

export const CLAUDE_SIGN_IN_PATH = "/settings/claude-sign-in";

export interface ClaudeSignInHost {
  db: Db;
  cli: Cli;
  accounts(): Promise<readonly Account[]>;
  isOwner(githubId: number): boolean;
  requireCsrf(request: IncomingMessage, session: Session): Promise<URLSearchParams>;
  redirect(response: ServerResponse, location: string): void;
  page(response: ServerResponse, status: number, html: string): void;
  now(): Date;
}

const key = (account: Pick<Account, "githubId" | "label">) => `${account.githubId}:${account.label}`;

/** One account's facts after a check, in plain lines. */
export function checkLines(check: Check): string[] {
  const lines = [
    check.signedIn.loggedIn ? `Signed in as ${check.signedIn.email ?? "an account with no email"}${check.signedIn.subscription ? ` (${check.signedIn.subscription})` : ""}` : "Not signed in",
    `Token expires ${check.expiresBefore ?? "unknown"} before the check, ${check.expiresAfter ?? "unknown"} after`,
    `Scopes: ${check.scopes.length ? check.scopes.join(", ") : "none stored"}`,
  ];
  if ("problem" in check.meter) lines.push(`Meter: ${check.meter.problem}`);
  else for (const one of check.meter.limits) lines.push(`Meter ${one.kind}${one.model ? ` (${one.model})` : ""}: ${one.percent}%${one.resetsAt ? `, resets ${one.resetsAt}` : ""}`);
  return lines;
}

export function createClaudeSignInRoutes(host: ClaudeSignInHost) {
  /** What the page shows per account until the console restarts: a link waiting for its code, the last check, or what went wrong. */
  const shown = new Map<string, { link?: string; check?: Check; problem?: string; at: Date }>();

  /** The accounts this person may sign in and check: their own, or every one for the owner. */
  const theirs = async (session: Session) => {
    const accounts = await host.accounts();
    return host.isOwner(session.githubId) ? accounts : accounts.filter((account) => account.githubId === session.githubId);
  };

  const render = async (session: Session) => {
    const accounts = await theirs(session);
    const rows = accounts.map((account) => {
      const said = shown.get(key(account));
      const hidden = `<input type="hidden" name="github_id" value="${account.githubId}"><input type="hidden" name="label" value="${escapeHtml(account.label)}">`;
      const begin = post(session, `${CLAUDE_SIGN_IN_PATH}/begin`, `${hidden}<button class="btn gh sm" type="submit">Sign in</button>`);
      const check = post(session, `${CLAUDE_SIGN_IN_PATH}/check`, `${hidden}<button class="btn gh sm" type="submit">Check</button>`);
      const code = said?.link
        ? `<p><a href="${escapeHtml(said.link)}" target="_blank" rel="noopener noreferrer">Open the claude.ai sign-in</a>, sign in as this account, then paste the code it shows.</p>` +
          post(session, `${CLAUDE_SIGN_IN_PATH}/finish`, `${hidden}<input name="code" required autocomplete="off" aria-label="Code"><button class="btn sm" type="submit">Finish</button>`)
        : "";
      const facts = said?.check ? `<ul>${checkLines(said.check).map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>` : "";
      const problem = said?.problem ? `<p class="mu">${escapeHtml(said.problem)}</p>` : "";
      return `<section><h2>${escapeHtml(account.label)}</h2><div>${begin}${check}</div>${code}${facts}${problem}</section>`;
    });
    const missing = host.cli.installed() ? "" : `<p class="mu">The Claude CLI is not on this machine yet: run the machine script again.</p>`;
    return door("Claude sign-in", `${missing}${rows.join("") || `<p class="mu">No Claude account of yours is connected.</p>`}<a class="btn gh" href="/settings">Back to Settings</a>`);
  };

  return {
    async signedIn(request: IncomingMessage, response: ServerResponse, url: URL, session: Session): Promise<boolean> {
      const path = url.pathname;
      if (path !== CLAUDE_SIGN_IN_PATH && !path.startsWith(`${CLAUDE_SIGN_IN_PATH}/`)) return false;
      if (request.method !== "POST") {
        if (path !== CLAUDE_SIGN_IN_PATH) return false;
        host.page(response, 200, await render(session));
        return true;
      }
      const form = await host.requireCsrf(request, session);
      const account = (await theirs(session)).find((one) => String(one.githubId) === form.get("github_id") && one.label === form.get("label"));
      if (!account) {
        host.redirect(response, CLAUDE_SIGN_IN_PATH);
        return true;
      }
      const at = host.now();
      const step = path.slice(CLAUDE_SIGN_IN_PATH.length + 1);
      try {
        if (step === "begin") {
          shown.set(key(account), { link: await host.cli.begin(account), at });
        } else if (step === "finish") {
          await host.cli.finish(account, form.get("code") ?? "");
          // Recorded once the CLI has the sign-in, whatever the check after it finds.
          await audit(host.db, "claude_signed_in", { githubId: session.githubId, login: session.login }, { account: account.label, accountGithubId: account.githubId });
          shown.set(key(account), { check: await host.cli.check(account), at });
        } else if (step === "check") {
          shown.set(key(account), { check: await host.cli.check(account), at });
        } else return false;
      } catch (error) {
        if (!(error instanceof CliProblem)) throw error;
        shown.set(key(account), { problem: error.message, at });
      }
      host.redirect(response, CLAUDE_SIGN_IN_PATH);
      return true;
    },
  };
}
