/**
 * "Needs you": every decision card that waits for an answer (src/cards.ts),
 * from every account, newest first, with the answered ones folded away
 * under a count. Under the cards: what agents could not reach, stalled
 * claims, the reader's accounts whose saved prompt is out of date, and the open incidents, by-hand issues and unranked triage that
 * wait on the reader (home.ts), which were the old Hub landing's (#6948).
 *
 * A card leads with the one thing that matters, its question, then the
 * answers as buttons: one press answers it. Who asked, on which issue, and
 * the plan's words are smaller and lower.
 */

import { answerOf, ANSWER_MOST, mayAnswer, type Answerer, type Card } from "../cards.js";
import { fixPlace, mayGrant, type Gap } from "../gaps.js";
import type { Session } from "../sessions.js";
import type { Stall } from "../stalls.js";
import { promptCurrent, promptWords, type PromptAccount } from "../starts.js";
import type { Waiting } from "../home.js";
import { hrefOf, type IssueRow } from "../work.js";
import { PRIORITY_WORD } from "./work-pages.js";
import { markdown } from "./markdown.js";
import { releaseWords } from "../issue-now.js";
import { agoInline, count, emptyRow, escapeHtml, face, heading, icon, post, shell, status } from "./pages.js";
import { accountAnchor, copyPrompt, TASKS_URL } from "./prompt-pages.js";

export const CARDS_PATH = "/needs-you";
interface Drawn {
  session: Session;
  person: Pick<Answerer, "githubId" | "owner">;
  now: Date;
  /** What was not done about one card, said on it. */
  problem?: { card: number; words: string } | undefined;
}

const issueLink = (card: Card) => `<a href="${hrefOf({ isPull: false, number: card.issue })}">Issue <span class="mono">#${card.issue}</span></a>${card.title ? ` · ${escapeHtml(card.title)}` : ""}`;

/** One card that waits: the question, the answers, then who asked and the plan. */
function openCard(card: Card, drawn: Drawn): string {
  const can = mayAnswer(card, drawn.person);
  const action = `${CARDS_PATH}/${card.id}/answer`;
  const inner = (option: Card["options"][number]) =>
    `<span class="mid"><span class="tt">${escapeHtml(option.label)}</span>${option.recommended ? `<span class="chip on">Recommended</span>` : ""}</span><span class="mt">${escapeHtml(option.effect)}</span>` +
    // Said by the console, not by whoever wrote the option: what a press on it does.
    `<span class="mt sm">${option.builds && card.planId !== null ? "Starts the build" : "Starts nothing"}</span>`;
  const options = card.options
    .map((option, index) =>
      can
        ? `<button class="opt${option.recommended ? " rec" : ""}" type="submit" name="option" value="${index + 1}">${inner(option)}</button>`
        : `<div class="opt off${option.recommended ? " rec" : ""}">${inner(option)}</div>`,
    )
    .join("");
  const problem = drawn.problem?.card === card.id ? `<div class="mid gap" role="alert">${status("bad", "Not done")}<span class="fx">${escapeHtml(drawn.problem.words)}</span></div>` : "";
  const answers = can
    ? post(drawn.session, action, options, ' class="cop" data-once') +
      post(
        drawn.session,
        action,
        `<textarea class="ta" name="text" rows="1" data-send-keys required maxlength="${ANSWER_MOST}" placeholder="Something else: your own answer" aria-label="Something else: your own answer to card ${card.id}"></textarea>` +
          `<button class="btn gh sm" type="submit">Send</button>`,
        ' class="cel" data-once',
      )
    : `<div class="cop">${options}</div><p class="mt">${escapeHtml(card.byLogin)}, whose account asked, or the owner answers this.</p>`;
  const plan = card.planBody ? `<details id="card-plan-${card.id}"><summary>Read the plan</summary><div class="md">${markdown(card.planBody)}</div></details>` : "";
  return (
    `<article class="cd" id="card-${card.id}" aria-labelledby="card-q-${card.id}">` +
    `<h2 class="cq" id="card-q-${card.id}">${escapeHtml(card.question)}</h2>` +
    problem +
    answers +
    `<p class="mt">Recommended because: ${escapeHtml(card.reason)}</p>` +
    `<div class="mt mid gap">${status("wt", "Waiting for an answer")}<span class="who">${face(card.byLabel, true, true, true)}</span>` +
    `<span>Waiting · ${escapeHtml(card.byLabel)} asks · ${issueLink(card)} · ${escapeHtml(agoInline(card.askedAt, drawn.now))}</span></div>` +
    plan +
    `</article>`
  );
}

/** The cards that wait, each answerable where it stands. */
const openCards = (cards: readonly Card[], drawn: Drawn) => `<div class="cds">${cards.map((card) => openCard(card, drawn)).join("")}</div>`;

/** What an answered card says of its answer, in a line. */
function answerLine(card: Card): string {
  const { picked, text } = answerOf(card);
  if (picked) return escapeHtml(picked);
  if (text) return `Something else: ${escapeHtml(text.length > 160 ? `${text.slice(0, 160)}…` : text)}`;
  return "Built from the issue's page";
}

const answeredRow = (card: Card, now: Date) =>
  `<div class="r t top" id="card-${card.id}">${status("ok", "Answered")}<div class="bx"><div class="tt">${escapeHtml(card.question)}</div>` +
  `<div class="mt">Answered: ${answerLine(card)}</div>` +
  `<div class="mt">${card.answeredBy ? `${escapeHtml(card.answeredBy)} · ` : ""}${escapeHtml(card.byLabel)} asked · ${issueLink(card)}${card.answeredAt ? ` · ${escapeHtml(agoInline(card.answeredAt, now))}` : ""}</div></div></div>`;

export interface NeedsYou {
  /** What a press did not do, when the card it was about is no longer one of the open ones. */
  said?: string | undefined;
  open: readonly Card[];
  answered: { total: number; cards: readonly Card[] };
  /** What agents reported they could not reach (gaps.ts), every account's, newest report first. */
  gaps?: readonly Gap[];
  /** The claims flagged as stalled (stalls.ts), every account's, longest quiet first. */
  stalls?: readonly Stall[];
  /** The reader's own accounts whose task runs an older saved prompt (home.ts, starts.ts `promptCurrent`). */
  prompts?: readonly PromptAccount[];
  /** The open incidents, by-hand issues and unranked triage that wait on the reader (home.ts), read at length. */
  waiting?: Pick<Waiting, "incidents" | "by_hand" | "triage">;
}

/** "No activity for 4 hours, last was Account A": what a stalled row says. */
const stallWords = (stall: Pick<Stall, "lastActivityAt" | "lastBy">, now: Date) =>
  `No activity for ${count(Math.max(0, Math.floor((now.getTime() - stall.lastActivityAt.getTime()) / 3_600_000)))} hours${stall.lastBy ? `, last was ${escapeHtml(stall.lastBy)}` : ""}`;

/** The three kinds of issue that wait on the reader, each a section of its own at the foot of the page. */
export const ISSUE_KINDS = ["incidents", "by_hand", "triage"] as const;
type IssueKind = (typeof ISSUE_KINDS)[number];

const ISSUE_KIND: Record<IssueKind, { title: string; symbol: string }> = {
  incidents: { title: "Incidents", symbol: status("bad", "Open incident") },
  by_hand: { title: "By hand", symbol: status("wt", "Done by hand") },
  triage: { title: "Triage, no priority", symbol: status("dr", "Triage, no priority") },
};

const issueRow = (kind: IssueKind, issue: IssueRow, now: Date) =>
  `<a class="r t" href="${hrefOf({ isPull: false, number: issue.number })}">${ISSUE_KIND[kind].symbol}<div class="bx"><div class="ttl"><span class="tt el">${escapeHtml(issue.title)}</span>` +
  (issue.priority === "P1" || issue.priority === "P2" ? `<span class="chip">${PRIORITY_WORD[issue.priority]}</span>` : "") +
  `</div><div class="mt el">Issue <span class="mono">#${issue.number}</span>${issue.areas[0] ? ` · ${escapeHtml(issue.areas[0])}` : ""} · Asked by ${escapeHtml(issue.askedBy)}</div></div>` +
  `<span class="fa sm">${escapeHtml(agoInline(issue.changedAt, now))}</span></a>`;

/** One kind of issue that waits on the reader. Nothing when none does. */
function issueSection(kind: IssueKind, group: Waiting[IssueKind], now: Date): string {
  if (!group.total) return "";
  const more = group.total > group.rows.length ? `<p class="note">The first ${count(group.rows.length)} of ${count(group.total)}.</p>` : "";
  return (
    `<section class="st" id="${kind}"><div class="sec">${ISSUE_KIND[kind].title} <span class="n">${count(group.total)}</span></div>` +
    `<div class="grp">${group.rows.map((issue) => issueRow(kind, issue, now)).join("")}</div>${more}</section>`
  );
}

export const STALLS_PATH = `${CARDS_PATH}/stalls`;

/**
 * One stalled claim: which issue, how long it has been quiet and whose it
 * was, then the two things to do about it. Anyone signed in may release it
 * now, or start another agent on it (a plan first, as every start is).
 */
function stallRow(stall: Stall, session: Session, now: Date): string {
  const where = [stall.branch ? `Branch <span class="mono">${escapeHtml(stall.branch)}</span>` : "", stall.pull !== null ? `<a href="${hrefOf({ isPull: true, number: stall.pull })}">Pull request <span class="mono">#${stall.pull}</span></a>` : ""]
    .filter(Boolean)
    .join(" · ");
  const release = post(session, `${STALLS_PATH}/${stall.number}/release`, `<button class="btn gh sm" type="submit" aria-label="Release #${stall.number}">Release it</button>`, " data-once");
  const another = post(
    session,
    `/issues/${stall.number}/start`,
    `<input type="hidden" name="kind" value="plan"><input type="hidden" name="account" value=""><button class="btn gh sm" type="submit" aria-label="Start another agent on #${stall.number}">Start another agent on it</button>`,
    " data-once",
  );
  return (
    // A row with actions: on a phone its words keep the width and the buttons drop under them (styles.ts `.ac`, `.ra`).
    `<div class="r t top ac" id="stall-${stall.number}">${status("wt", "Stalled")}` +
    `<div class="bx"><div class="tt"><a href="${hrefOf({ isPull: false, number: stall.number })}">Issue <span class="mono">#${stall.number}</span></a>${stall.title ? ` · ${escapeHtml(stall.title)}` : ""}</div>` +
    `<div class="mt">Stalled: ${stallWords(stall, now)}</div>` +
    (where ? `<div class="mt">${where}</div>` : "") +
    `<div class="mt">${releaseWords(stall, now)}</div></div>` +
    `<div class="ra">${release}${another}</div></div>`
  );
}

/** "Stalled": the flagged claims under the gaps. Nothing when there are none. */
function stallsSection(stalls: readonly Stall[], session: Session, now: Date): string {
  if (!stalls.length) return "";
  return `<section class="st" id="stalled"><div class="sec">Stalled <span class="n">${count(stalls.length)}</span></div><div class="grp">${stalls.map((stall) => stallRow(stall, session, now)).join("")}</div></section>`;
}

export const GAPS_PATH = `${CARDS_PATH}/gaps`;

/**
 * One gap: who cannot reach what, for which issue, how often it was said,
 * and where it is put right. Its account's person, or the owner, presses
 * "Granted" once it is; anyone else reads it.
 */
function gapRow(gap: Gap, session: Session, person: Drawn["person"], now: Date): string {
  const reports = gap.reports > 1 ? ` · ${count(gap.reports)} reports, the newest ${escapeHtml(agoInline(gap.lastAt, now))}` : ` · ${escapeHtml(agoInline(gap.lastAt, now))}`;
  const issue = gap.issue !== null ? ` · <a href="${hrefOf({ isPull: false, number: gap.issue })}">Issue <span class="mono">#${gap.issue}</span></a>` : "";
  const grant = mayGrant(gap, person)
    ? post(session, `${GAPS_PATH}/${gap.id}/granted`, `<button class="btn gh sm" type="submit" aria-label="Granted: ${escapeHtml(gap.label)} can reach ${escapeHtml(gap.what)}">Granted</button>`, " data-once")
    : "";
  return (
    `<div class="r t top${grant ? " ac" : ""}" id="gap-${gap.id}">${status(gap.couldGoOn ? "wt" : "bad", gap.couldGoOn ? "Went on without it" : "Stopped by it")}` +
    `<div class="bx"><div class="tt">${escapeHtml(gap.label)} cannot reach ${escapeHtml(gap.what)}</div>` +
    `<div class="mt">Needed for: ${escapeHtml(gap.neededFor)}</div>` +
    `<div class="mt">${escapeHtml(fixPlace(gap.kind))}</div>` +
    `<div class="mt mid gap"><span class="who">${face(gap.label, true, true, true)}</span><span>${escapeHtml(gap.kind)}${issue}${reports}</span></div></div>` +
    `${grant ? `<div class="ra">${grant}</div>` : ""}</div>`
  );
}

/** "Can't reach": the open gaps under the cards. Nothing when there are none. */
function gapsSection(gaps: readonly Gap[], session: Session, person: Drawn["person"], now: Date): string {
  if (!gaps.length) return "";
  return `<section class="st" id="gaps"><div class="sec">Can't reach <span class="n">${count(gaps.length)}</span></div><div class="grp">${gaps.map((gap) => gapRow(gap, session, person, now)).join("")}</div></section>`;
}

/**
 * One account whose task runs an older saved prompt: its name, what is
 * wrong, and the versions smaller; then what does the job from the row
 * (copy the prompt, open Claude's tasks, start a test). No dismiss: the row
 * is gone once a start reports the current version.
 */
function promptRow(account: PromptAccount, session: Session): string {
  // It lands on Starting agents, where the start shows as a row, refused or not.
  const test = post(
    session,
    "/settings/accounts/test",
    `<input type="hidden" name="label" value="${escapeHtml(account.label)}">` +
      `<button class="btn gh sm" type="submit" aria-label="Start a test agent in ${escapeHtml(account.label)}">Start a test agent</button>`,
    " data-once",
  );
  const tasks = `<a class="btn gh sm" href="${TASKS_URL}" target="_blank" rel="noreferrer">${icon("out")}<span>Claude tasks</span></a>`;
  return (
    `<div class="r t top ac" id="prompt-${escapeHtml(accountAnchor(account))}">${status("wt", "Out of date")}` +
    `<div class="bx"><div class="tt">${escapeHtml(account.label)} · Saved prompt is out of date</div>` +
    `<div class="mt">${promptWords(promptCurrent(account))}</div></div>` +
    `<div class="ra">${copyPrompt()}${tasks}${test}</div></div>`
  );
}

/** "Out-of-date prompt": the reader's accounts whose task needs the new prompt pasted. Nothing when none does. */
function promptsSection(accounts: readonly PromptAccount[], session: Session): string {
  if (!accounts.length) return "";
  return `<section class="st" id="prompt"><div class="sec">Out-of-date prompt <span class="n">${count(accounts.length)}</span></div><div class="grp">${accounts.map((account) => promptRow(account, session)).join("")}</div></section>`;
}

export function needsYouPage(session: Session, data: NeedsYou, drawn: Omit<Drawn, "session" | "from">): string {
  const lead = `<div class="sec lead">Waiting for an answer${data.open.length ? ` <span class="n">${count(data.open.length)}</span>` : ""}</div>`;
  const waiting = data.open.length
    ? openCards(data.open, { ...drawn, session })
    : `<div class="grp"><div class="r">${status("ok", "Nothing waiting")}<span class="mu">No card is waiting for an answer.</span></div></div>`;
  const folded = data.answered.total
    ? `<details class="cdn st" id="answered"><summary class="sec">Answered <span class="n">${count(data.answered.total)}</span></summary>` +
      `<div class="grp">${data.answered.cards.map((card) => answeredRow(card, drawn.now)).join("") || emptyRow("None.")}</div>` +
      (data.answered.total > data.answered.cards.length ? `<p class="note">The newest ${count(data.answered.cards.length)}.</p>` : "") +
      `</details>`
    : "";
  const said = data.said ? `<div class="grp"><div class="r" role="alert">${status("bad", "Not done")}<span class="fx">${escapeHtml(data.said)}</span></div></div>` : "";
  const gaps = gapsSection(data.gaps ?? [], session, drawn.person, drawn.now) + stallsSection(data.stalls ?? [], session, drawn.now) + promptsSection(data.prompts ?? [], session);
  const issues = data.waiting ? ISSUE_KINDS.map((kind) => issueSection(kind, (data.waiting as NonNullable<NeedsYou["waiting"]>)[kind], drawn.now)).join("") : "";
  return shell("/needs-you", session, "Needs you", heading("Needs you"), `${said}${lead}<div class="stack">${waiting}${gaps}${issues}${folded}</div>`);
}
