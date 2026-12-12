/**
 * What an issue's server page draws of starting agents (src/starts.ts): its
 * one Agents section, with a row for each agent and start on it and the way
 * to start the next. Starting agents itself, its setup and its dialogs are
 * React (web/pages/accounts.tsx, #7405); the issue page follows in #7400.
 */

import { madeBy, rowsOf, type WorkingAgent } from "../agent-talk.js";
import { blockersRest, isLive, LIVE_MINUTES, notPickingUp, pastFlagTime, startsHeld, queueRowLine, queueRowWords } from "../facts.js";
import { warningLead, warningParts, type WarningLine } from "../gaps.js";
import type { Session } from "../sessions.js";
import { failureWords, NEVER_PICKED_UP, noDeepWords, type Account, type Depth, type Plan, type StartRow } from "../starts.js";
import { hrefOf } from "../work.js";
import { standingWords } from "../plan-standing.js";
import { kindTitle, rowAsker, type QueueRow } from "../queue.js";
import { accountAnchor, ACCOUNTS_PATH } from "../../web/routes.js";
import { agentRow } from "./issue-agents.js";
import { agoInline, emptyRow, escapeHtml, icon, post, startLead, status, type Symbol } from "./pages.js";

/** Each kind of start in a word: on a start's row, here and on Starting agents (accounts-data.ts). */
export const START_KIND_WORD: Record<StartRow["kind"], string> = { test: "Test", plan: "Plan", build: "Build", answer: "Answer", chore: "Fix", investigate: "Investigate", resume: "Resume", job: "Job", review: "Review" };
/** "Deep · " before a deep start's account (#7010); a standard start says nothing, as every start did before depths. */
export const depthLead = (start: Pick<StartRow, "depth">) => (start.depth === "deep" ? "Deep · " : "");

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
export function startState(start: Pick<StartRow, "outcome" | "reason" | "kind" | "at">, now: Date, sessionsKnown = false): { symbol: Symbol; word: string; said: boolean } {
  // A build that never checked in and was given back (#7087): Anthropic did start it, so "Not started" would be wrong.
  if (start.outcome === "failed" && start.reason === NEVER_PICKED_UP) return { symbol: "bad", word: "Never picked up", said: false };
  if (start.outcome === "failed") return { symbol: "bad", word: "Not started", said: false };
  if (start.outcome === "asked") return isLive(start.at, now) ? { symbol: "run", word: "Starting", said: false } : { symbol: "bad", word: "No answer from Anthropic", said: true };
  // A test and an answer have no issue page to say more: once started, that is all there is to show here.
  if (start.kind === "test" || start.kind === "answer") return { symbol: "ok", word: "Started", said: false };
  if (isLive(start.at, now)) return { symbol: "run", word: "Starting", said: false };
  // Only where the page holds the sessions on the issue (its Agents section, where a start with a session is that session's row) is "did not check in" known.
  if (!sessionsKnown || pastFlagTime(start.at, now)) return { symbol: "idle", word: "Started", said: false };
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
      : `<span class="tt el">${START_KIND_WORD[start.kind]}</span>`;
  const by = start.byAgent ? `${start.by} (${start.byAgent})` : start.by;
  const lead = withIssue && start.issue !== null ? `${START_KIND_WORD[start.kind]} · ` : "";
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
    `<div class="mt${failed ? "" : " el"}">${startLead({ start: start.id })}${lead}${depthLead(start)}${escapeHtml(start.account)} · by ${escapeHtml(by)} · ${escapeHtml(agoInline(start.at, now))}${escapeHtml(failed)}</div></div>${open}</div>`
  );
}

/**
 * One start in the start queue (#7018), on its issue's page: what it is, its
 * place, who asked, and Cancel for its asker or the owner. The whole line is
 * the Work page (web/pages/work.tsx, #7420).
 */
function queueRow(session: Session, row: QueueRow, now: Date, { cancel, back }: { cancel: boolean; back: string }): string {
  const words = queueRowWords(row);
  const press =
    cancel && row.state !== "starting"
      ? post(session, `/queue/${row.id}/cancel`, `<input type="hidden" name="back" value="${escapeHtml(back)}"><button class="btn gh sm" type="submit">Cancel</button>`, " data-once")
      : "";
  return (
    `<div class="r t${press ? " ac" : ""}" id="queue-${row.id}">${status(row.state === "starting" ? "run" : "wt", words)}<div class="bx"><div class="tt el">${escapeHtml(kindTitle(row.kind))}</div>` +
    `<div class="mt el">${escapeHtml(queueRowLine(row))} · ${escapeHtml(rowAsker(row))} · ${escapeHtml(agoInline(row.createdAt, now))}</div></div>${press}</div>`
  );
}

/** "Blocked by #6451 and 8 more" (#7181), the first blocker linked and every one named in its title. */
export function blockedChip(blockers: readonly number[]): string {
  const [first] = blockers;
  if (first === undefined) return "";
  const all = blockers.map((number) => `#${number}`).join(", ");
  return `<span class="chip" title="${escapeHtml(`Blocked by ${all}`)}">Blocked by <a class="mono" href="/issues/${first}">#${first}</a>${escapeHtml(blockersRest(blockers))}</span>`;
}

export interface IssueAgents {
  /** Whether the reader is the owner: with their GitHub id, whether a plan's agent row leads to its card on Work (#7385). Left out, not. */
  owner?: boolean;
  /** Why no agent is started on this item, or null when one can be. */
  refusal: string | null;
  /** The open issues that block it (facts.ts `blockedBy`): said in place of the start control. */
  blockedBy?: readonly number[];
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
  const blocked = data.blockedBy?.length ? blockedChip(data.blockedBy) : "";
  if (data.refusal && !blocked && !data.starts.length && !data.agents.length) return "";
  const kind = data.plan ? "build" : "plan";
  const ready = data.accounts.filter((account) => account.ready);
  // An account with no room this hour for a plan or build (while the Hub is on, its last starts are kept for Hub answers: starts.ts ANSWER_RESERVE),
  // at its usage limit or near full by its own meter (#7467), or not picking up starts (#7087), is offered but cannot be pressed: the start would be refused.
  const full = (account: Account) => !account.planRoom || startsHeld(account, now) || notPickingUp(account);
  const action = `/issues/${number}/start`;
  const choice = (value: string, words: string, full: boolean) =>
    `<button class="mi${full ? " off" : ""}" type="submit" name="account" value="${escapeHtml(value)}"${full ? " disabled" : ""}>${escapeHtml(words)}</button>`;
  // While an agent is live on it, a press asks first (start-http.ts), and the menu says so before the press (#6950).
  const asks = data.live ? " (asks first)" : "";
  const verb = kind === "build" ? "Build the plan" : "Plan it";
  // The depth it starts at (#7010): a build its plan's recommendation, a plan standard; deep only while some account has a deep task.
  const deepAny = ready.some((account) => account.deep);
  const depth: Depth = deepAny ? (data.plan?.depth ?? "standard") : "standard";
  const radio = (value: Depth, words: string, off: string | null) =>
    `<label${off ? ` title="${escapeHtml(off)}"` : ""}><input type="radio" name="depth" value="${value}"${value === depth ? " checked" : ""}${off ? " disabled" : ""}>${words}</label>`;
  const depths = `<fieldset class="dp" aria-label="Depth">${radio("standard", "Standard", null)}${radio("deep", "Deep", deepAny ? null : noDeepWords(null))}</fieldset>`;
  const control = data.refusal
    ? blocked
    : ready.length
      ? `<details class="menu"><summary class="btn gh sm">${kind === "build" ? "Build the plan" : "Start an agent"}</summary><div class="pop">` +
        post(
          session,
          action,
          `<input type="hidden" name="kind" value="${kind}">` +
            depths +
            // The yes is to the plan on this page: a newer one posted since is not built by this press.
            (data.plan ? `<input type="hidden" name="plan" value="${data.plan.id}">` : "") +
            // With no account free now, the start waits in the start queue (#7018) instead of being refused, so it can always be pressed.
            choice("", `${verb}, any free account${ready.every(full) ? " (waits in line)" : asks}`, false) +
            ready.map((account) => choice(`${account.githubId}:${account.label}`, `${verb} in ${account.label}${startsHeld(account, now) ? " (at its limit)" : notPickingUp(account) ? " (not picking up)" : asks}`, full(account))).join(""),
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
  const rows = queued.map(({ row, cancel }) => queueRow(session, row, now, { cancel, back: `/issues/${number}` })).join("") + plan + agents.map((agent) => agentRow(agent, now, { githubId: session.githubId, owner: data.owner ?? false })).join("") + loose.map((start) => startRow(session, start, now, { withIssue: false, sessionsKnown: true, answered: data.answered?.get(start.id) ?? null })).join("");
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
