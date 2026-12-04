/**
 * The pages for starting agents (src/starts.ts): Settings, Starting agents
 * (which Claude accounts can be started, the form that stores an account's
 * start address, and what has been started), and the part of an issue's page
 * that starts an agent on it.
 */

import type { Session } from "../sessions.js";
import { failureWords, STARTS_AN_HOUR, TASK_PROMPT, type Account, type Plan, type StartRow } from "../starts.js";
import { hrefOf } from "../work.js";
import { agoInline, emptyRow, escapeHtml, face, heading, icon, menu, post, section, shell, status } from "./pages.js";

export const ACCOUNTS_PATH = "/settings/accounts";
export const ADDRESS_PATH = `${ACCOUNTS_PATH}/address`;

const KIND_WORD: Record<StartRow["kind"], string> = { test: "Test", plan: "Plan", build: "Build" };

const addressHref = (label: string) => `${ADDRESS_PATH}?${new URLSearchParams({ label }).toString()}`;

/** One start, as a row: what it was for, where, who asked, and whether Anthropic started it. */
function startRow(session: Session, start: StartRow, now: Date, { withIssue = true }: { withIssue?: boolean } = {}): string {
  const what =
    withIssue && start.issue !== null
      ? `<a class="tt el" href="${hrefOf({ isPull: false, number: start.issue })}">${escapeHtml(start.title ?? `Issue ${start.issue}`)}</a><span class="mono mu">#${start.issue}</span>`
      : `<span class="tt el">${KIND_WORD[start.kind]}</span>`;
  const by = start.byAgent ? `${start.by} (${start.byAgent})` : start.by;
  const lead = withIssue && start.issue !== null ? `${KIND_WORD[start.kind]} · ` : "";
  const failed = start.outcome === "failed" ? ` · ${failureWords(start.reason ?? "")}` : "";
  // A session's page opens only for the Claude account it runs in, so only that account's person is given the link.
  const open =
    start.sessionUrl && start.accountLogin === session.login
      ? `<a class="btn gh sm op" href="${escapeHtml(start.sessionUrl)}" rel="noreferrer" title="Open session">${icon("out")}<span class="x-lbl">Open session</span></a>`
      : "";
  return (
    `<div class="r t sr">${start.outcome === "started" ? status("ok", "Started") : start.outcome === "asked" ? status("wt", "Starting") : status("bad", "Not started")}` +
    `<div class="bx"><div class="ttl">${what}</div>` +
    // What Anthropic answered is read whole, so a failed start's line is not cut short.
    `<div class="mt${failed ? "" : " el"}">${lead}${escapeHtml(start.account)} · by ${escapeHtml(by)} · ${escapeHtml(agoInline(start.at, now))}${escapeHtml(failed)}</div></div>${open}</div>`
  );
}

interface AccountsData {
  accounts: readonly Account[];
  starts: readonly StartRow[];
  /** False while the console holds no key to seal a token with. */
  canStore: boolean;
  now: Date;
  /** Why a start asked for from this page was not made. */
  problem?: string;
}

export function accountsPage(session: Session, data: AccountsData): string {
  const header = `<a class="ib bk" href="/settings" aria-label="Back to settings" title="Back to settings">${icon("back")}</a>` + heading("Starting agents");
  const rows = data.accounts
    .map((account) => {
      const own = account.githubId === session.githubId;
      // Whether it can be started is the symbol; the words are what the symbol cannot say.
      const state = account.ready
        ? `${account.startedLastHour} of ${STARTS_AN_HOUR} started this hour${account.working.length ? ` · on ${account.working.map((number) => `#${number}`).join(", ")}` : ""}`
        : "No start address";
      const items = !own
        ? ""
        : `<a class="mi" href="${addressHref(account.label)}">${account.ready ? "Replace the start address" : "Set the start address"}</a>` +
          (account.ready
            ? post(session, `${ACCOUNTS_PATH}/test`, `<input type="hidden" name="label" value="${escapeHtml(account.label)}"><button class="mi" type="submit">Start a test agent</button>`, " data-once") +
              post(session, `${ACCOUNTS_PATH}/remove`, `<input type="hidden" name="label" value="${escapeHtml(account.label)}"><button class="mi" type="submit">Remove the start address</button>`, " data-once")
            : "");
      return (
        `<div class="r t">${face(account.label, false, true)}<div class="bx"><div class="tt el">${escapeHtml(account.label)}</div>` +
        `<div class="mt el">${escapeHtml(account.login)} · ${escapeHtml(state)}</div></div>` +
        status(account.ready ? "ok" : "off", account.ready ? "Can be started" : "No start address") +
        (items ? menu(`More for ${account.label}`, icon("more", "dots"), items) : "") +
        `</div>`
      );
    })
    .join("");
  const blocked = data.canStore ? "" : `<div class="grp"><div class="r" role="alert">${status("wt", "Waiting")}<span class="fx">A token can't be kept until the console is connected to GitHub.</span></div></div>`;
  const prompt =
    `<section class="st"><div class="sec">The task's prompt` +
    `<button class="ib cp tail" type="button" data-copy="${escapeHtml(TASK_PROMPT)}" aria-label="Copy the prompt" title="Copy the prompt">${icon("copy")}</button></div>` +
    `<div class="grp pad md"><pre class="wr"><code>${escapeHtml(TASK_PROMPT)}</code></pre></div></section>`;
  const refused = data.problem ? `<div class="grp"><div class="r" role="alert">${status("bad", "Not started")}<span class="fx">${escapeHtml(data.problem)}</span></div></div>` : "";
  const body =
    blocked +
    refused +
    `<div class="g21"><div class="stack">` +
    section("Claude accounts", rows || emptyRow("No Claude account is connected."), { count: data.accounts.length, link: `<a href="/settings/gateway">The gateway</a>` }) +
    section("Started", data.starts.map((start) => startRow(session, start, data.now)).join("") || emptyRow("Nothing has been started."), data.starts.length ? { count: data.starts.length } : {}) +
    `</div><div class="stack">${prompt}</div></div>`;
  return shell("/settings", session, "Starting agents", header, body);
}

/** The form that stores one account's start address. What was typed as the token is never sent back. */
export function addressPage(session: Session, label: string, typed: { url: string; problem?: string } = { url: "" }): string {
  const header = `<a class="ib bk" href="${ACCOUNTS_PATH}" aria-label="Back to starting agents" title="Back to starting agents">${icon("back")}</a>` + heading(`Start address for ${label}`);
  const form = post(
    session,
    ADDRESS_PATH,
    `<input type="hidden" name="label" value="${escapeHtml(label)}">` +
      `<label class="lbl" for="url">The task's address</label>` +
      `<span class="fld"><input id="url" name="url" type="url" required maxlength="200" autocomplete="off" spellcheck="false" placeholder="https://api.anthropic.com/v1/claude_code/routines/…/fire" value="${escapeHtml(typed.url)}"></span>` +
      `<label class="lbl" for="token">The task's token</label>` +
      `<span class="fld"><input id="token" name="token" type="password" required maxlength="420" autocomplete="off" spellcheck="false" placeholder="sk-ant-oat01-…"></span>` +
      (typed.problem ? `<p class="say" role="alert">${status("bad", "Not saved")}<span>${escapeHtml(typed.problem)}</span></p>` : "") +
      `<div class="mid two"><a class="btn gh" href="${ACCOUNTS_PATH}">Cancel</a><button class="btn" type="submit">Save</button></div>`,
    ` class="cn wd" data-once`,
  );
  const body =
    `<section class="st"><div class="sec">Address and token</div><div class="grp pad">${form}</div>` +
    `<p class="note">The token is kept sealed, is sent only to Anthropic, and is not shown again.</p></section>`;
  return shell("/settings", session, `Start address for ${label}`, header, body);
}

export interface IssueAgents {
  /** Why no agent is started on this item, or null when one can be. */
  refusal: string | null;
  accounts: readonly Account[];
  starts: readonly StartRow[];
  /** The plan waiting for a yes, if there is one. */
  plan: Plan | null;
}

/** An issue's page: what was started on it, the plan that waits, and the way to start the next agent. */
export function issueAgents(session: Session, number: number, data: IssueAgents, now: Date): string {
  if (data.refusal && !data.starts.length) return "";
  const kind = data.plan ? "build" : "plan";
  const ready = data.accounts.filter((account) => account.ready);
  const action = `/work/issues/${number}/start`;
  const choice = (value: string, words: string, full: boolean) =>
    `<button class="mi${full ? " off" : ""}" type="submit" name="account" value="${escapeHtml(value)}"${full ? " disabled" : ""}>${escapeHtml(words)}</button>`;
  const verb = kind === "build" ? "Build the plan" : "Plan it";
  const control = data.refusal
    ? ""
    : ready.length
      ? `<details class="menu"><summary class="btn gh sm">${kind === "build" ? "Build the plan" : "Start an agent"}</summary><div class="pop">` +
        post(
          session,
          action,
          `<input type="hidden" name="kind" value="${kind}">` +
            // The yes is to the plan on this page: a newer one posted since is not built by this press.
            (data.plan ? `<input type="hidden" name="plan" value="${data.plan.id}">` : "") +
            choice("", `${verb}, any free account`, ready.every((account) => !account.room)) +
            ready.map((account) => choice(`${account.githubId}:${account.label}`, `${verb} in ${account.label}`, !account.room)).join(""),
          " data-once",
        ) +
        // A plan can be asked for again while one waits: the new one replaces it.
        (kind === "build" ? post(session, action, `<input type="hidden" name="kind" value="plan">${choice("", "Plan it again", ready.every((account) => !account.room))}`, " data-once") : "") +
        `</div></details>`
      : `<a class="btn gh sm off" href="${ACCOUNTS_PATH}" title="No Claude account can be started yet">Start an agent</a>`;
  const plan = data.plan
    ? `<div class="r t">${status("wt", "Waiting for a yes")}<div class="bx"><div class="tt">Plan posted</div>` +
      `<div class="mt el">${escapeHtml(data.plan.byLabel)} · ${escapeHtml(agoInline(data.plan.postedAt, now))}</div></div></div>`
    : "";
  const rows = plan + data.starts.map((start) => startRow(session, start, now, { withIssue: false })).join("");
  return `<section class="st"><div class="sec">Agents<span class="tail mid">${control}</span></div><div class="grp">${rows || emptyRow("None started.")}</div></section>`;
}
