/**
 * The pages for starting agents (src/starts.ts): Settings, Starting agents
 * (which Claude accounts can be started and what has been started), the
 * setup that opens over it and takes an account from nothing to a test
 * start one step at a time, the two small dialogs that replace and remove a
 * stored start address, and the part of an issue's page that starts an
 * agent on it.
 */

import { rowsOf, type WorkingAgent } from "../agent-talk.js";
import { isLive, isQuiet, LIVE_MINUTES, madeBy } from "../agent-state.js";
import { waitsOnPerson, warningLead, warningParts, type Gap, type Reach, type WarningLine } from "../gaps.js";
import { REPOSITORY } from "../github.js";
import type { Session } from "../sessions.js";
import {
  accountFlag,
  ACCOUNTS_PATH,
  failureWords,
  isLimited,
  isSilent,
  NEVER_PICKED_UP,
  nextTest,
  nextTestWords,
  PROMPT_VERSION,
  REPLACE_PATH,
  SETUP_PATH,
  setupHref as setupAt,
  silentWords,
  promptCurrent,
  promptWords,
  STARTS_AN_HOUR,
  TASK_PROMPT,
  TASKS_URL,
  type Account,
  type Plan,
  type StartRow,
} from "../starts.js";
import { hrefOf } from "../work.js";
import { standingWords } from "../plan-standing.js";
import { waitingWords, type QueueRow } from "../queue.js";
import { kindWord } from "../starts.js";
import { agentRow } from "./agent-view-pages.js";
import { accountAnchor, copyPrompt, flagStatus } from "./prompt-pages.js";
import { limitControl, usageBars, usageLines } from "./usage-pages.js";
import { usageOf, type AccountUsage } from "../usage.js";
import { agoInline, emptyRow, escapeHtml, face, heading, icon, menu, post, section, shell, startLead, status, type Symbol } from "./pages.js";

export { ACCOUNTS_PATH, REPLACE_PATH, SETUP_PATH };
export const ADDRESS_PATH = `${ACCOUNTS_PATH}/address`;
export const REMOVE_PATH = `${ACCOUNTS_PATH}/remove`;
const labelLink = (path: string, label: string) => escapeHtml(`${path}?${new URLSearchParams({ label }).toString()}`);

/** The setup's steps, in order, as its progress names them. */
const SETUP_STEPS = ["Task", "Trigger", "Start address", "Test"] as const;
export type SetupStep = 1 | 2 | 3 | 4;
export const isSetupStep = (value: number): value is SetupStep => Number.isInteger(value) && value >= 1 && value <= SETUP_STEPS.length;
export const setupHref = (label: string, step?: SetupStep) => setupAt(label, step);
/** The same address, as it is written into a page. */
const setupLink = (label: string, step?: SetupStep) => escapeHtml(setupHref(label, step));

const KIND_WORD: Record<StartRow["kind"], string> = { test: "Test", plan: "Plan", build: "Build", answer: "Answer", chore: "Fix", investigate: "Investigate" };

/**
 * A start's mark follows the work, not the call (#6875 item 11): Anthropic
 * taking the start is not the plan being done. It spins only while it can
 * still be on its way (#6950): asked, or started with its session not yet
 * checked in, for at most `LIVE_MINUTES`. After that a start no session has
 * answered "Did not check in". Long past the quiet hours, what became of it
 * is no longer known here (its session may have aged off the page), so it is
 * plainly "Started". Once its session checks in, its issue's page shows that
 * session's own row instead. A test start is done when it is started.
 */
export function startState(start: StartRow, now: Date, sessionsKnown = false): { symbol: Symbol; word: string; said: boolean } {
  // A build that never checked in and was given back (#7087): Anthropic did start it, so "Not started" would be wrong.
  if (start.outcome === "failed" && start.reason === NEVER_PICKED_UP) return { symbol: "bad", word: "Never picked up", said: false };
  if (start.outcome === "failed") return { symbol: "bad", word: "Not started", said: false };
  if (start.outcome === "asked") return isLive(start.at, now) ? { symbol: "run", word: "Starting", said: false } : { symbol: "bad", word: "No answer from Anthropic", said: true };
  // A test and an answer have no issue page to say more: once started, that is all there is to show here.
  if (start.kind === "test" || start.kind === "answer") return { symbol: "ok", word: "Started", said: false };
  if (isLive(start.at, now)) return { symbol: "run", word: "Starting", said: false };
  // Only where the page holds the sessions on the issue (its Agents section, where a start with a session is that session's row) is "did not check in" known.
  if (!sessionsKnown || isQuiet(start.at, now)) return { symbol: "idle", word: "Started", said: false };
  return { symbol: "bad", word: "Did not check in", said: true };
}

/** One start, as a row: its number (the one a person says, and `list_starts` answers), what it was for, where, who asked, and how far it got. */
function startRow(
  session: Session,
  start: StartRow,
  now: Date,
  { withIssue = true, sessionsKnown = false, answered = null }: { withIssue?: boolean; sessionsKnown?: boolean; answered?: "plan" | "session" | null } = {},
): string {
  const what =
    withIssue && start.issue !== null
      ? `<a class="tt el" href="${hrefOf({ isPull: false, number: start.issue })}">${escapeHtml(start.title ?? `Issue ${start.issue}`)}</a><span class="mono mu">#${start.issue}</span>`
      : `<span class="tt el">${KIND_WORD[start.kind]}</span>`;
  const by = start.byAgent ? `${start.by} (${start.byAgent})` : start.by;
  const lead = withIssue && start.issue !== null ? `${KIND_WORD[start.kind]} · ` : "";
  // A plan start whose plan was posted did its work; one whose session has left the issue did check in, so neither spins nor "did not check in".
  const state =
    answered === "plan"
      ? ({ symbol: "ok", word: "Plan posted", said: true } as const)
      : answered === "session"
        ? ({ symbol: "idle", word: "Checked in, since left this issue", said: true } as const)
        : startState(start, now, sessionsKnown);
  const failed = start.outcome === "failed" ? ` · ${failureWords(start.reason ?? "")}` : state.said ? ` · ${state.word}` : "";
  // A session's page opens only for the Claude account it runs in, so only that account's person is given the link.
  const open =
    start.sessionUrl && start.accountLogin === session.login
      ? `<a class="btn gh sm op" href="${escapeHtml(start.sessionUrl)}" rel="noreferrer" title="Open session">${icon("out")}<span class="x-lbl">Open session</span></a>`
      : "";
  return (
    `<div class="r t sr">${status(state.symbol, state.word, state.symbol === "run" ? new Date(start.at.getTime() + LIVE_MINUTES * 60_000) : null)}` +
    `<div class="bx"><div class="ttl">${what}</div>` +
    // What Anthropic answered is read whole, so a failed start's line is not cut short.
    `<div class="mt${failed ? "" : " el"}">${startLead({ start: start.id })}${lead}${escapeHtml(start.account)} · by ${escapeHtml(by)} · ${escapeHtml(agoInline(start.at, now))}${escapeHtml(failed)}</div></div>${open}</div>`
  );
}

/**
 * Health's line for each Claude account not picking up starts (#7087, starts.ts `isSilent`), linking to its row on Starting
 * agents. Drawn as pages.ts draws its own "This console" lines.
 */
export const silentLines = (accounts: readonly Account[]) =>
  accounts
    .filter((account) => account.ready && isSilent(account))
    .map(
      (account) =>
        `<div class="r d">${status("wt", "Not picking up starts")}<span class="lb">${escapeHtml(account.label)}</span>` +
        `<span class="mu sm va"><a href="${ACCOUNTS_PATH}#${escapeHtml(accountAnchor(account))}">${escapeHtml(silentWords(account))}</a></span></div>`,
    )
    .join("");

/** Said wherever a token would be stored, while the console holds no key to seal one with. */
const NO_KEY = "A token can't be kept until the console is connected to GitHub.";

/** The prompt a person saves on the scheduled task, under a heading that holds its copy button. */
const promptSection = (title: string, frame: (code: string) => string) =>
  `<section class="st"><div class="sec">${title}` +
  `${copyPrompt(" tail")}</div>` +
  `${frame(`<code>${escapeHtml(TASK_PROMPT)}</code>`)}</section>`;

/**
 * One start in the start queue (#7018): what it is, its place, who asked, and
 * Cancel for its asker or the owner. `back` is where Cancel comes back to.
 */
export function queueRow(session: Session, row: QueueRow, now: Date, { cancel, back, withIssue }: { cancel: boolean; back: string; withIssue: boolean }): string {
  const what = kindWord(row.kind);
  const title = `${what.charAt(0).toUpperCase()}${what.slice(1)}${withIssue && row.issue !== null ? ` on #${row.issue}` : ""}`;
  const words =
    row.state === "needs_yes"
      ? "Needs your yes"
      : row.state === "held"
        ? "Held"
        : row.state === "starting"
          ? "Starting now"
          : row.place !== null
            ? waitingWords(row.place)
            : "Waiting for a free slot.";
  const why = row.state === "waiting" && row.reason ? ` · ${row.reason}` : "";
  const after = row.after !== null ? ` · after #${row.after}` : "";
  const asker = row.byAgent ? `${row.by} (${row.byAgent})` : row.by;
  const link = withIssue && row.issue !== null ? `<a href="${escapeHtml(hrefOf({ isPull: row.kind === "chore", number: row.issue }))}">${escapeHtml(title)}</a>` : escapeHtml(title);
  const press =
    cancel && row.state !== "starting"
      ? post(session, `/queue/${row.id}/cancel`, `<input type="hidden" name="back" value="${escapeHtml(back)}"><button class="btn gh sm" type="submit">Cancel</button>`, " data-once")
      : "";
  return (
    `<div class="r t${press ? " ac" : ""}" id="queue-${row.id}">${status(row.state === "starting" ? "run" : "wt", words)}<div class="bx"><div class="tt el">${link}${withIssue && row.title ? ` <span class="fa">${escapeHtml(row.title)}</span>` : ""}</div>` +
    `<div class="mt el">${escapeHtml(words)}${escapeHtml(after)}${escapeHtml(why)} · ${escapeHtml(asker)} · ${escapeHtml(agoInline(row.createdAt, now))}</div></div>${press}</div>`
  );
}

interface AccountsData {
  accounts: readonly Account[];
  starts: readonly StartRow[];
  /** False while the console holds no key to seal a token with. */
  canStore: boolean;
  now: Date;
  /** What agents reported they could not reach, and what each account last said it can (gaps.ts). */
  gaps?: readonly Gap[];
  reach?: readonly Reach[];
  /** What each account has done today and in the last 7 days, and its usage limit (usage.ts). */
  usage?: ReadonlyMap<string, AccountUsage>;
  /** Who reads the page: a gap links to its Inbox row only for the person it waits on, whose Inbox draws it (#7076). */
  reader?: { githubId: number; owner: boolean };
  /** The start queue (#7018): the rows in line, how many agents run now, and how many may. */
  queue?: { line: readonly QueueRow[]; running: number; atATime: number };
}

/** Under an account's row: what its newest session said it can reach, and each open gap with where it is put right. */
function reachLines(account: Account, data: AccountsData): string {
  const same = (one: { githubId: number; label: string }) => one.githubId === account.githubId && one.label === account.label;
  const reach = data.reach?.find(same);
  const gaps = (data.gaps ?? []).filter(same);
  const can = reach
    ? `<div class="mt">Can reach: ${reach.connectors.length ? escapeHtml(reach.connectors.join(", ")) : "no connectors"} <span class="fa sm">${escapeHtml(agoInline(reach.sentAt, data.now))}</span></div>`
    : `<div class="mt mu">Can reach: not reported yet</div>`;
  const said = (gap: Gap) => `Cannot reach ${escapeHtml(gap.what)}`;
  const cannot = gaps.map((gap) => `<div class="mt">${data.reader && waitsOnPerson(gap, data.reader) ? `<a href="/inbox#gap-${gap.id}">${said(gap)}</a>` : said(gap)} · ${escapeHtml(gap.kind)}${gap.reports > 1 ? ` · ${gap.reports} reports` : ""}</div>`).join("");
  return can + cannot;
}

/**
 * Whether the account's task runs the current prompt, which any start proves
 * (its agent passes the prompt's version on get_start).
 */
const promptLine = (account: Account) => {
  const prompt = promptCurrent(account);
  return prompt.current ? `<div class="mt">Runs the current prompt</div>` : `<div class="mt">Saved prompt ${promptWords(prompt)}</div>`;
};

/** `over` is the setup, when it is open: it is drawn over this page, which then takes no click. */
export function accountsPage(session: Session, data: AccountsData, over = ""): string {
  const header = `<a class="ib bk" href="/settings" aria-label="Back to settings" title="Back to settings">${icon("back")}</a>` + heading("Starting agents");
  const rows = data.accounts
    .map((account) => {
      const own = account.githubId === session.githubId;
      const usage = data.usage ? usageOf(data.usage, account, data.now) : null;
      const limited = isLimited(account, data.now);
      // An old prompt needs pasting whatever else is true; its symbol shows only when nothing before it in `accountFlag`, nor the limit, does (one symbol per row).
      const stale = account.ready && !promptCurrent(account).current;
      // What the account needs of its person: the same rule as the Inbox's Accounts rows (#6879), so the two cannot disagree.
      const flag = accountFlag(account, { at: data.now, facts: account });
      // Whether it can be started is the symbol; the words are what the symbol cannot say.
      const state = account.ready
        ? `${account.startedLastHour} of ${STARTS_AN_HOUR} started this hour${account.working.length ? ` · on ${account.working.map((number) => `#${number}`).join(", ")}` : ""}`
        : "No start address";
      // The one thing an account is likely to need is on its row: setting it up, or replacing its address, which is one form
      // and one press (#6880). What is rare, and what is hard to take back, sits in the menu; removing asks for the name first.
      const onRow =
        (stale ? copyPrompt() : "") +
        (own && !account.ready
          ? `<a class="btn gh sm" href="${setupLink(account.label)}">Set up</a>`
          : own
            ? `<a class="btn gh sm" href="${labelLink(REPLACE_PATH, account.label)}">Replace</a>`
            : "");
      const items =
        own && account.ready
          ? post(session, `${ACCOUNTS_PATH}/test`, `<input type="hidden" name="label" value="${escapeHtml(account.label)}"><button class="mi" type="submit">Start a test agent</button>`, " data-once") +
            `<a class="mi" href="${labelLink(REMOVE_PATH, account.label)}">Remove the start address</a>`
          : "";
      // Every save rewrites when it was stored, a first one and a replacement alike, so the row says "stored".
      const stored = account.setAt ? ` · Address stored ${agoInline(account.setAt, data.now)}` : "";
      return (
        // A row with a button gives its words the whole width on a phone, and its controls the line under them (styles.ts `.ac`).
        `<div class="r t us${onRow ? " ac" : ""}" id="${escapeHtml(accountAnchor(account))}">${face(account.label, false, true)}<div class="bx"><div class="tt el">${escapeHtml(account.label)}</div>` +
        `<div class="mt">${escapeHtml(account.login)} · ${escapeHtml(state)}${escapeHtml(stored)}</div>` +
        // Not picking up starts (#7087): the console chooses it for nothing until something from it checks in; a test still goes.
        (account.ready && isSilent(account)
          ? `<div class="mt">${escapeHtml(silentWords(account))} Nothing is started in it until a session of it checks in; a test still goes. ${escapeHtml(nextTestWords(nextTest(account), data.now))}</div>`
          : "") +
        // Signed out and a refused start have no words elsewhere on the row, so each gets its own line. Only the account's own person
        // can put either right (a refused start's fix is the row's own Replace button), so only they are told what to do.
        (flag?.kind === "signed_out" ? `<div class="mt">${own ? `${escapeHtml(flag.words)}.` : "Signed out of the console."}</div>` : "") +
        (flag?.kind === "start_refused" ? `<div class="mt">${escapeHtml(flag.words)}.</div>` : "") +
        `${account.ready ? promptLine(account) : ""}${reachLines(account, data)}` +
        // Its usage, and for its own person the control that marks it at its limit (a person marks no one else's).
        `${usage ? usageLines(usage, data.now) : ""}${usage && own ? limitControl(session, account.label, usage, data.now) : ""}</div>` +
        (usage ? usageBars(usage) : "") +
        (limited ? status("wt", "At its limit") : flag ? flagStatus(flag) : status("ok", "Can be started")) +
        onRow +
        (items ? menu(`More for ${account.label}`, icon("more", "dots"), items) : "") +
        `</div>`
      );
    })
    .join("");
  const blocked = data.canStore ? "" : `<div class="grp"><div class="r" role="alert">${status("wt", "Waiting")}<span class="fx">${NO_KEY}</span></div></div>`;
  const prompt = promptSection("The task's prompt", (code) => `<div class="grp pad md"><pre class="wr">${code}</pre></div>`);
  // Why a start or a mark asked for from this page was not made is the frame's notice line (notice.ts).
  const body =
    blocked +
    `<div class="g21"><div class="stack">` +
    section("Claude accounts", rows || emptyRow("No Claude account is connected."), { count: data.accounts.length, link: `<a href="/settings/gateway">MCP gateway</a>` }) +
    (data.queue
      ? section(
          `In line · ${data.queue.running} of ${data.queue.atATime} running`,
          data.queue.line.map((row) => queueRow(session, row, data.now, { cancel: Boolean(data.reader && (data.reader.owner || data.reader.githubId === row.byGithubId)), back: ACCOUNTS_PATH, withIssue: true })).join("") ||
            emptyRow("Nothing is waiting. A start goes at once while fewer agents run than Settings allows."),
          data.queue.line.length ? { count: data.queue.line.length, link: `<a href="/settings#queue">At a time</a>` } : { link: `<a href="/settings#queue">At a time</a>` },
        )
      : "") +
    section("Started", data.starts.map((start) => startRow(session, start, data.now)).join("") || emptyRow("Nothing has been started."), data.starts.length ? { count: data.starts.length } : {}) +
    `</div><div class="stack">${prompt}</div></div>`;
  return shell("/settings", session, "Starting agents", header, body, over);
}

/** The two values Claude hands back, the token first because Claude shows it first and only once. `replacing` is true when one is already stored. */
const addressFields = (replacing: boolean, typedUrl?: string) =>
  `<div class="fd"><label class="lbl" for="token">Token</label>` +
  `<span class="fld"><input id="token" name="token" type="password" required maxlength="420" autocomplete="off" spellcheck="false" placeholder="sk-ant-oat01-…" autofocus data-ask></span>` +
  `<p class="note">${replacing ? "Regenerate, in the task's Edit dialog, makes a new one. The one stored here then stops working." : "Shown once, in the API token dialog, as soon as the task is created."}</p></div>` +
  `<div class="fd"><label class="lbl" for="url">Address</label>` +
  `<span class="fld"><input id="url" name="url" type="url" required maxlength="200" autocomplete="off" spellcheck="false" placeholder="https://api.anthropic.com/v1/claude_code/routines/…/fire" value="${escapeHtml(typedUrl ?? "")}"></span>` +
  `<p class="note">The Fire URL, in the task's Edit dialog under its API trigger.</p></div>`;

const SEALED = `<span class="fx sm fa">Kept sealed, sent only to Anthropic, never shown again</span>`;

/** A small dialog over a page (Starting agents, unless `close` names another), closed by going back to it. Shared with connect-pages.ts. */
export const smallDialog = (id: string, title: string, inner: string, close: string = ACCOUNTS_PATH) =>
  `<div class="scrim" aria-hidden="true"></div>` +
  `<div class="dlg new su" role="dialog" aria-modal="true" aria-labelledby="${id}">` +
  // The title names the account, so it wraps where it does not fit; it is never cut short.
  `<div class="hd"><h2 id="${id}" class="fx">${escapeHtml(title)}</h2>` +
  `<a class="ib" href="${escapeHtml(close)}" aria-label="Close" title="Close" data-esc>${icon("close")}</a></div>` +
  inner +
  `</div>`;

export interface AddressDialog {
  /** One of this person's own accounts that has a start address, by name. */
  label: string;
  /** When the address it has now was stored. */
  setAt: Date | null;
  canStore: boolean;
  now: Date;
  /** The address as it was typed, when it was not saved. What was typed as the token is never sent back. */
  typedUrl?: string;
  /** Why it was not saved, or not removed. */
  problem?: string;
}

export const refusal = (problem: string | undefined) => (problem ? `<p class="say" role="alert">${status("bad", "Not done")}<span>${escapeHtml(problem)}</span></p>` : "");

/**
 * Replacing a stored start address (#6880): one form and one press, with
 * no confirm. The old one is overwritten, and the page it returns to says
 * when. The same two fields as the setup's third step, without its steps.
 */
export function replaceDialog(session: Session, data: AddressDialog): string {
  const hidden = `<input type="hidden" name="label" value="${escapeHtml(data.label)}"><input type="hidden" name="from" value="replace">`;
  return smallDialog(
    "replace",
    `Replace the start address of ${data.label}`,
    post(
      session,
      ADDRESS_PATH,
      hidden +
        `<div class="dbd">` +
        (data.canStore ? "" : `<p class="say" role="alert">${status("wt", "Waiting")}<span>${NO_KEY}</span></p>`) +
        (data.setAt ? `<p class="note">The one stored ${escapeHtml(agoInline(data.setAt, data.now))} is overwritten.</p>` : "") +
        addressFields(true, data.typedUrl) +
        refusal(data.problem) +
        `</div><div class="ft">${SEALED}<a class="btn gh" href="${ACCOUNTS_PATH}">Cancel</a>` +
        `<button class="btn${data.canStore ? "" : " off"}" type="submit"${data.canStore ? "" : " disabled"}>Save</button></div>`,
      " data-once",
    ),
  );
}

/**
 * Removing a start address, which is hard on purpose (#6880): the dialog
 * names the account, says what stops working, and asks for the account's
 * name typed out. The server refuses anything else (start-http.ts), which
 * is the guard; the script only keeps the button off until the name matches
 * (`data-match`), and with no script the button works and the server still checks.
 */
export function removeDialog(session: Session, data: AddressDialog): string {
  return smallDialog(
    "remove",
    `Remove the start address of ${data.label}`,
    post(
      session,
      REMOVE_PATH,
      `<input type="hidden" name="label" value="${escapeHtml(data.label)}">` +
        `<div class="dbd"><p>Agents can no longer be started in ${escapeHtml(data.label)}. Its scheduled task on Claude stays, and starting again there needs the token and the address pasted in again.</p>` +
        `<div class="fd"><label class="lbl" for="typed">Type the account's name to remove it</label>` +
        `<span class="fld"><input id="typed" name="typed" type="text" required maxlength="80" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="${escapeHtml(data.label)}" autofocus data-match="${escapeHtml(data.label)}"></span></div>` +
        refusal(data.problem) +
        `</div><div class="ft"><span class="fx"></span><a class="btn gh" href="${ACCOUNTS_PATH}">Cancel</a>` +
        `<button class="btn" type="submit">Remove the start address</button></div>`,
      " data-once",
    ),
  );
}

/**
 * A setup's numbered steps, each a link to its screen: the one shown is marked current, and one done shows a tick.
 * `href` answers an address already written for a page. Shared with connect-pages.ts.
 */
export function stepList(names: readonly string[], step: number, done: (at: number) => boolean, href: (at: number) => string): string {
  return (
    `<ol class="stp" aria-label="Steps">` +
    names
      .map((name, index) => {
        const at = index + 1;
        const mark = done(at) && at !== step ? status("ok", "Done") : `<span class="n" aria-hidden="true">${at}</span>`;
        return `<li><a class="${at === step ? "on" : done(at) ? "dn" : ""}" href="${href(at)}"${at === step ? ' aria-current="step"' : ""}>${mark}<span class="el">${name}</span></a></li>`;
      })
      .join("") +
    `</ol>`
  );
}

export interface SetupData {
  /** The account being set up: one of this person's own connections, by name. */
  label: string;
  step: SetupStep;
  /** True once a start address is stored for it. */
  ready: boolean;
  /** False while the console holds no key to seal a token with. */
  canStore: boolean;
  /** Its newest test start, if one was made. */
  lastTest: StartRow | null;
  now: Date;
  /** The address as it was typed, when it was not saved. What was typed as the token is never sent back. */
  typedUrl?: string;
  /** Why the address was not saved, or the test not started. */
  problem?: string;
}

/**
 * Setting an account up, as its own dialog over Starting agents: one step a
 * screen. The first two happen on Claude, where the console cannot see, so
 * they only say what to pick there. The third takes the two values Claude
 * hands back, the token first because Claude shows it first and only once.
 * The fourth starts a test agent and shows what came of it.
 */
export function setupDialog(session: Session, data: SetupData): string {
  const { label, step } = data;
  const tested = data.lastTest?.outcome === "started";
  // A step on Claude counts as done once the setup has moved past it; the two the console can see, when it sees them.
  const done = (at: SetupStep) => (at === 4 ? tested : at === 3 ? data.ready : data.ready || at < step);
  const progress = stepList(SETUP_STEPS, step, (at) => done(at as SetupStep), (at) => setupLink(label, at as SetupStep));
  const back = step > 1 ? `<a class="btn gh" href="${setupLink(label, (step - 1) as SetupStep)}">Back</a>` : "";
  const next = `<a class="btn" href="${setupLink(label, (step + 1) as SetupStep)}">Next</a>`;
  const problem = refusal(data.problem);
  const fact = (name: string, value: string, more = "") => `<dt>${name}</dt><dd><span>${value}</span>${more ? `<span class="fa">${more}</span>` : ""}</dd>`;
  const hidden = `<input type="hidden" name="label" value="${escapeHtml(label)}">`;

  let inner: string;
  if (step === 1) {
    inner =
      `<div class="dbd"><h3>Make a scheduled task</h3><dl class="kv">` +
      fact("On Claude", `<a href="${TASKS_URL}" target="_blank" rel="noreferrer">claude.ai/code/routines</a>`, `signed in to ${escapeHtml(label)}`) +
      fact("Press", "New task", "then Set up manually, if a menu opens") +
      fact("Prompt", `Version ${PROMPT_VERSION}`, "not expected to change again") +
      `</dl>` +
      promptSection("Its prompt", (code) => `<pre class="code wrap pr">${code}</pre>`) +
      `</div><div class="ft"><span class="fx"></span>${next}</div>`;
  } else if (step === 2) {
    inner =
      `<div class="dbd"><h3>Give it a repository and an API trigger</h3><dl class="kv">` +
      fact("Repository", escapeHtml(REPOSITORY)) +
      fact("Trigger", "API") +
      fact("Connectors", "The console's connector stays on", "under Advanced settings") +
      fact("Then", "Create") +
      `</dl></div><div class="ft"><span class="fx"></span>${back}${next}</div>`;
  } else if (step === 3) {
    inner = post(
      session,
      ADDRESS_PATH,
      hidden +
        `<div class="dbd"><h3>Paste what Claude hands back</h3>` +
        (data.canStore ? "" : `<p class="say" role="alert">${status("wt", "Waiting")}<span>${NO_KEY}</span></p>`) +
        addressFields(data.ready, data.typedUrl) +
        problem +
        `</div><div class="ft">${SEALED}${back}` +
        `<button class="btn${data.canStore ? "" : " off"}" type="submit"${data.canStore ? "" : " disabled"}>Save</button></div>`,
      " data-once",
    );
  } else {
    const test = (words: string, main: boolean) =>
      post(
        session,
        `${ACCOUNTS_PATH}/test`,
        `${hidden}<input type="hidden" name="from" value="setup">` + `<button class="btn${main ? "" : " gh"}${data.ready ? "" : " off"}" type="submit"${data.ready ? "" : " disabled"}>${words}</button>`,
        " data-once",
      );
    inner =
      `<div class="dbd"><h3>Start a test agent</h3>` +
      `<div class="grp">${data.lastTest ? startRow(session, data.lastTest, data.now, { withIssue: false }) : emptyRow(data.ready ? "None started yet." : "It has no start address yet.")}</div>` +
      problem +
      `</div><div class="ft"><span class="fx"></span>${back}` +
      (tested ? `${test("Test again", false)}<a class="btn" href="${ACCOUNTS_PATH}">Done</a>` : test("Start a test agent", true)) +
      `</div>`;
  }
  return smallDialog("set-up", `Set up ${label}`, progress + inner);
}

export interface IssueAgents {
  /** Why no agent is started on this item, or null when one can be. */
  refusal: string | null;
  accounts: readonly Account[];
  starts: readonly StartRow[];
  /** The plan waiting for a yes, if there is one. */
  plan: Plan | null;
  /** The sessions at work on it (on an epic, on anything under it), started from the console or checked in by themselves. */
  agents: readonly WorkingAgent[];
  /** What the accounts that could be started are said to lack for this issue (gaps.ts `startWarnings`), once per connector: said before a press, never a refusal. */
  warnings?: readonly WarningLine[];
  /** Who is live on it now (issue-now.ts `liveWords`), when someone is: a start then asks first. */
  live?: string | null;
  /** Starts that reached a session since gone from the issue, or whose plan was posted (issue-now.ts `answeredStarts`). */
  answered?: ReadonlyMap<number, "plan" | "session">;
  /** Its starts waiting in the start queue (#7018), each with whether this reader may cancel it. A build waiting for a yes is the plan's own row. */
  queued?: readonly { row: QueueRow; cancel: boolean }[];
}

/**
 * An issue's one Agents section (#6875 item 3): a row for each agent on it,
 * whether the console started it or it checked in by itself, one row per
 * account (agent-talk.ts `rowsOf`), each saying what is true of its work.
 * A start whose session has not checked in yet is its own row. "Start an
 * agent" sits in the section's header.
 */
export function issueAgents(session: Session, number: number, data: IssueAgents, now: Date): string {
  if (data.refusal && !data.starts.length && !data.agents.length) return "";
  const kind = data.plan ? "build" : "plan";
  const ready = data.accounts.filter((account) => account.ready);
  // An account with no room this hour for a plan or build (while the Hub is on, its last starts are kept for Hub answers: starts.ts ANSWER_RESERVE),
  // at its usage limit, or not picking up starts (#7087), is offered but cannot be pressed: the start would be refused.
  const full = (account: Account) => !account.planRoom || isLimited(account, now) || isSilent(account);
  const action = `/issues/${number}/start`;
  const choice = (value: string, words: string, full: boolean) =>
    `<button class="mi${full ? " off" : ""}" type="submit" name="account" value="${escapeHtml(value)}"${full ? " disabled" : ""}>${escapeHtml(words)}</button>`;
  // While an agent is live on it, a press asks first (start-http.ts), and the menu says so before the press (#6950).
  const asks = data.live ? " (asks first)" : "";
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
            // With no account free now, the start waits in the start queue (#7018) instead of being refused, so it can always be pressed.
            choice("", `${verb}, any free account${ready.every(full) ? " (waits in line)" : asks}`, false) +
            ready.map((account) => choice(`${account.githubId}:${account.label}`, `${verb} in ${account.label}${isLimited(account, now) ? " (at its limit)" : isSilent(account) ? " (not picking up)" : asks}`, full(account))).join(""),
          " data-once",
        ) +
        // A plan can be asked for again while one waits: the new one replaces it.
        (kind === "build" ? post(session, action, `<input type="hidden" name="kind" value="plan">${choice("", `Plan it again${ready.every(full) ? " (waits in line)" : asks}`, false)}`, " data-once") : "") +
        `</div></details>`
      : `<a class="btn gh sm off" href="${ACCOUNTS_PATH}" title="No Claude account can be started yet">Start an agent</a>`;
  // A session tied to its start only by its account and issue (it checked in with no link, or Anthropic answered with none)
  // takes that start's number here, where its row stands in for the start's own.
  const numbered = <Agent extends WorkingAgent>(agent: Agent): Agent => (agent.start === null ? { ...agent, start: data.starts.find((start) => madeBy(start, agent))?.id ?? null } : agent);
  const agents = rowsOf(data.agents).map((row) => ({ ...numbered(row), earlier: row.earlier.map(numbered) }));
  const sessions = agents.flatMap((row) => [row, ...row.earlier]);
  const loose = data.starts.filter((start) => !sessions.some((agent) => madeBy(start, agent)));
  // The plan that waits is said by its agent's row while that session is on the page; otherwise it has a row of its own,
  // which says where it stands (plan-standing.ts). One whose build is in the start queue is said by that row, above.
  const stands = data.plan ? standingWords(data.plan.id, data.plan.standing) : null;
  const inLine = data.plan !== null && ["queued", "held", "starting"].includes(data.plan.standing.kind);
  const plan =
    data.plan && stands && !inLine && !agents.some((agent) => agent.planWaiting?.id === data.plan?.id)
      ? `<div class="r t">${status(stands.symbol, stands.words)}<div class="bx"><div class="tt">${escapeHtml(data.plan.standing.kind === "no_build" ? `Plan ${data.plan.id}: ${stands.words.toLowerCase()}` : stands.words)}</div>` +
        `<div class="mt el">${escapeHtml(data.plan.byLabel)} · ${escapeHtml(agoInline(data.plan.postedAt, now))}</div></div></div>`
      : "";
  const queued = (data.queued ?? []).filter(({ row }) => row.state !== "needs_yes");
  const total = agents.length + loose.length + (plan ? 1 : 0) + queued.length;
  const rows = queued.map(({ row, cancel }) => queueRow(session, row, now, { cancel, back: `/issues/${number}`, withIssue: false })).join("") + plan + agents.map((agent) => agentRow(agent, now, true)).join("") + loose.map((start) => startRow(session, start, now, { withIssue: false, sessionsKnown: true, answered: data.answered?.get(start.id) ?? null })).join("");
  // A guess from the issue's words, said as one, with each account linked to its row in Settings, where its connectors are listed.
  const linked = (line: WarningLine) =>
    warningParts(line, (account) => `<a href="${ACCOUNTS_PATH}#${escapeHtml(accountAnchor(account))}">${escapeHtml(account.label)}</a>`).join("; ");
  const warned = data.warnings?.length
    ? `<div class="grp">${data.warnings
        .map((line) => `<div class="r" role="note">${status("wt", "Before you start")}<span class="fx">${escapeHtml(warningLead(line))} ${linked(line)}.</span></div>`)
        .join("")}</div>`
    : "";
  return `<section class="st" id="agents"><div class="sec">Agents${total ? ` <span class="n">${total}</span>` : ""}<span class="tail mid">${control}</span></div>${warned}<div class="grp">${rows || emptyRow("None started.")}</div></section>`;
}
