/**
 * A decision card drawn by the server (src/cards.ts), for the one server page
 * that still shows one: an agent's own page, while its plan waits for a yes
 * (#7187, `cardSection`). The Inbox itself is a React page (#7180,
 * web/pages/inbox.tsx, read from inbox-data.ts), and both say a card's size
 * and given-back line from inbox-data.ts. Also the Stuck page (#7173).
 *
 * A card leads with the one thing that matters, its question, then the
 * answers as buttons: one press answers it. A plan posted with what it
 * changes (#7054) is drawn as something to look at instead: the outcome as
 * the headline, the issue and pull request, one before → after row per
 * change, what a person will see, the size as tiles, and the answers.
 */

import { ANSWER_MOST, mayAnswer, type Answerer, type Card, type ChangeState, type PlanChange } from "../cards.js";
import type { Session } from "../sessions.js";
import { hrefOf } from "../work.js";
import { clock } from "../day.js";
import { quietFor, releaseWords } from "../issue-now.js";
import { ACCOUNT_WORD, FIX_WORD, START_WORD } from "../facts.js";
import type { OutOfUsage, StuckItem, StuckRow } from "../stalls.js";
import { releaseButton } from "./work-pages.js";
import { markdown } from "./markdown.js";
import { agoInline, CARDS_PATH, count, emptyRow, escapeHtml, face, heading, icon, post, shell, stallsHref, STALLS_PATH, status, type Viewer } from "./pages.js";
import { splitMeter } from "./charts.js";
import { CHANGE_SYMBOL, returnedWords, sizeTiles } from "./inbox-data.js";

export { CARDS_PATH, STALLS_PATH };
interface Drawn {
  session: Session;
  person: Pick<Answerer, "githubId" | "owner">;
  now: Date;
  /** What was not done about one card, said on it. */
  problem?: { card: number; words: string } | undefined;
  /** Where an answer comes back to when the card is drawn somewhere other than the Inbox: an agent's page (card-http.ts `cardBack`). */
  back?: string | undefined;
}

/** The field that carries `back` with an answer: the agent's page the card is drawn on, where the answer comes back to. */
const backField = (drawn: Drawn) => (drawn.back ? `<input type="hidden" name="back" value="${escapeHtml(drawn.back)}">` : "");

/** What was not done about this card, if that is what the last press was about. */
const problemFor = (drawn: Drawn, card: number) =>
  drawn.problem?.card === card ? `<div class="mid gap" role="alert">${status("bad", "Not done")}<span class="fx">${escapeHtml(drawn.problem.words)}</span></div>` : "";

const issueLink = (card: Card) => `<a href="${hrefOf({ isPull: false, number: card.issue })}">Issue <span class="mono">#${card.issue}</span></a>${card.title ? ` · ${escapeHtml(card.title)}` : ""}`;

/** On a card opened again because its build never checked in (#7087): what happened, so a press is not taken for a second build. */
const returnedNote = (card: Pick<Card, "returned" | "state">) => {
  const words = returnedWords(card);
  return words ? `<div class="mid gap" role="note">${status("wt", "Given back")}<span class="fx">${escapeHtml(words)}</span></div>` : "";
};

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
  const problem = problemFor(drawn, card.id);
  const answers = can
    ? post(drawn.session, action, backField(drawn) + options, ' class="cop" data-once') +
      post(
        drawn.session,
        action,
        backField(drawn) +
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
    returnedNote(card) +
    answers +
    `<p class="mt">Recommended because: ${escapeHtml(card.reason)}</p>` +
    `<div class="mt mid gap">${status("wt", "Waiting for an answer")}<span class="who">${face(card.byLabel, true, true, true)}</span>` +
    `<span>Waiting · ${escapeHtml(card.byLabel)} asks · ${issueLink(card)} · ${escapeHtml(agoInline(card.askedAt, drawn.now))}</span></div>` +
    plan +
    `</article>`
  );
}


/** One side of a change: its symbol when it names a state, then its short label. */
const side = (label: string, state: ChangeState | null) =>
  `<span class="cs">${state ? status(CHANGE_SYMBOL[state].symbol, CHANGE_SYMBOL[state].word) : ""}<span class="el">${escapeHtml(label)}</span></span>`;

const changeRow = (change: PlanChange) =>
  `<li class="cr"><span class="cw el">${escapeHtml(change.what)}</span>${side(change.now, change.nowState)}` +
  `<span class="ca" role="img" aria-label="becomes">${icon("open")}</span>${side(change.after, change.afterState)}</li>`;

/** A tile: a number, or a short word, over what it counts. */
const tile = (value: string, word: string, extra = "") => `<div class="cz"><span class="v">${value}</span><span class="w">${escapeHtml(word)}</span>${extra}</div>`;

/** The size tiles (inbox-data.ts `sizeTiles`), with a meter of added against taken out when a pull request was read. */
function tiles(card: Card): string {
  const all = sizeTiles(card)
    .map(({ value, word, split }) =>
      tile(escapeHtml(value), word, split ? splitMeter({ added: split.added, removed: split.removed, said: `${count(split.added)} added, ${count(split.removed)} taken out` }) : ""),
    )
    .join("");
  return all ? `<div class="czs">${all}</div>` : "";
}

/** A plan's card that says what it changes (#7054), in the issue's eight parts. */
function factCard(card: Card, drawn: Drawn): string {
  const can = mayAnswer(card, drawn.person);
  const action = `${CARDS_PATH}/${card.id}/answer`;
  const pull = card.pull;
  const fixUp = pull !== null && !pull.merged && pull.state === "open";
  // 1. What kind of plan, whose, and when.
  const kind =
    `<div class="ck mid gap"><span class="ckk" role="img" aria-label="${fixUp ? "Fix-up plan" : "New work plan"}" title="${fixUp ? "Fix-up plan" : "New work plan"}">${icon(fixUp ? "pulls" : "plus")}</span>` +
    `${face(card.byLabel, true, true, true)}<span class="fa sm">${escapeHtml(agoInline(card.askedAt, drawn.now))}</span></div>`;
  // 3. The issue and the pull request.
  const pullFact = pull
    ? `<a href="${hrefOf({ isPull: true, number: pull.number })}"><span class="mono">#${pull.number}</span></a>` +
      (pull.additions !== null && pull.deletions !== null ? ` <span class="add">+${count(pull.additions)}</span> <span class="del">−${count(pull.deletions)}</span>` : "")
    : "New";
  const facts =
    `<dl class="cf"><div><dt>Issue</dt><dd><a href="${hrefOf({ isPull: false, number: card.issue })}"><span class="mono">#${card.issue}</span></a>${card.title ? ` <span class="el">${escapeHtml(card.title)}</span>` : ""}</dd></div>` +
    `<div><dt>Pull request</dt><dd>${pullFact}</dd></div></dl>`;
  // 4. Before → after.
  const changes = card.facts.changes.length ? `<ul class="cc" aria-label="What changes">${card.facts.changes.map(changeRow).join("")}</ul>` : "";
  // 5. What a person will see.
  const see = card.facts.youWillSee.length ? `<ul class="cy" aria-label="What you will see">${card.facts.youWillSee.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>` : "";
  // 7. The answers: the recommended one first, each its label and one small line.
  const order = card.options.map((option, index) => ({ option, index })).sort((a, b) => Number(b.option.recommended) - Number(a.option.recommended));
  const inner = (option: Card["options"][number]) =>
    `<span class="mid"><span class="tt">${escapeHtml(option.label)}</span>` +
    (option.recommended ? `<span class="chip on" title="${escapeHtml(card.reason)}">Recommended</span>` : "") +
    // Said by the console, not by whoever wrote the option: what a press on it does.
    (option.builds && card.planId !== null ? `<span class="cbm" role="img" aria-label="Starts the build" title="Starts the build">${icon("mark")}</span>` : "") +
    `</span><span class="mt sm el" title="${escapeHtml(option.effect)}">${escapeHtml(option.effect)}</span>`;
  const buttons = order
    .map(({ option, index }) =>
      can
        ? `<button class="opt${option.recommended ? " rec" : ""}" type="submit" name="option" value="${index + 1}">${inner(option)}</button>`
        : `<div class="opt off${option.recommended ? " rec" : ""}">${inner(option)}</div>`,
    )
    .join("");
  const answers = can ? post(drawn.session, action, backField(drawn) + buttons, ' class="cop" data-once') : `<div class="cop">${buttons}</div><p class="mt">${escapeHtml(card.byLogin)}, whose account asked, or the owner answers this.</p>`;
  // 8. The links: the plan, the pull request, and the person's own words, each opening in place.
  const own = can
    ? `<details class="cx" id="card-own-${card.id}"><summary>Answer in your own words</summary>` +
      post(
        drawn.session,
        action,
        `${backField(drawn)}<textarea class="ta" name="text" rows="2" data-send-keys required maxlength="${ANSWER_MOST}" aria-label="Your own answer to card ${card.id}"></textarea><button class="btn gh sm" type="submit">Send</button>`,
        ' class="cel" data-once',
      ) +
      `</details>`
    : "";
  const plan = card.planBody ? `<details class="cx" id="card-plan-${card.id}"><summary>Read the whole plan</summary><div class="md">${markdown(card.planBody)}</div></details>` : "";
  const openPull = pull ? `<a class="cxl" href="${hrefOf({ isPull: true, number: pull.number })}">Open the PR</a>` : "";
  const problem = problemFor(drawn, card.id);
  return (
    `<article class="cd cdf" id="card-${card.id}" aria-labelledby="card-q-${card.id}">` +
    kind +
    // 2. What is true after, not a question. The question stays as its accessible description.
    `<h2 class="cq" id="card-q-${card.id}" title="${escapeHtml(card.question)}">${escapeHtml(card.facts.outcome ?? card.question)}</h2>` +
    problem +
    returnedNote(card) +
    facts +
    changes +
    see +
    tiles(card) +
    answers +
    `<div class="cl">${plan}${openPull}${own}</div>` +
    `</article>`
  );
}

/** One card that waits, in the layout its plan was posted for. */
const oneCard = (card: Card, drawn: Drawn) => (card.facts.outcome ? factCard(card, drawn) : openCard(card, drawn));

/**
 * A plan's open card as the Inbox draws it, for its agent's own page (#7187): the plan's words and the choices, so the
 * choice can be made there. It answers through the Inbox's own route, and the answer comes back to `back`.
 */
export const cardSection = (card: Card, drawn: Drawn & { back: string }) =>
  `<section class="st" id="card"><div class="sec">Waiting for an answer</div><div class="cds">${oneCard(card, drawn)}</div></section>`;

/** A section of rows under its title and count, the first rows when there are more. Nothing when it is empty. */
function rowsSection<Row>(id: string, title: string, group: { total: number; rows: readonly Row[] }, row: (one: Row) => string): string {
  if (!group.total) return "";
  const more = group.total > group.rows.length ? `<p class="note">The first ${count(group.rows.length)} of ${count(group.total)}.</p>` : "";
  return `<section class="st" id="${id}"><div class="sec">${title} <span class="n">${count(group.total)}</span></div><div class="grp">${group.rows.map(row).join("")}</div>${more}</section>`;
}

// ── Stuck ────────────────────────────────────────────────────────────────────

/** What the Stuck page draws: everything stuck (stalls.ts `stuckNow`), the claims held by an account out of usage, and the epic it was cut to. */
export interface StallsData {
  rows: readonly StuckItem[];
  usage: readonly OutOfUsage[];
  /** The epic in the address, with its title when the console holds it. */
  epic: { number: number; title: string | null } | null;
}

/** The words a session last checked in with, for a row whose agent left no note. */
const STATE_SAID: Record<string, string> = {
  starting: "Last said it was starting",
  working: "Last said it was working",
  blocked: "Last said it was blocked",
  waiting_for_review: "Last said it was waiting for review",
  done: "Last said it was done",
  limit_hit: "Last said its account reached a usage limit",
};

/** A pull request to pick up from, else the branch, else nothing. */
const leftBehind = (stall: Pick<StuckRow, "pull" | "branch">) =>
  stall.pull !== null
    ? ` · <a href="${hrefOf({ isPull: true, number: stall.pull })}">Pull request <span class="mono">#${stall.pull}</span></a>`
    : stall.branch
      ? ` · <span class="mono">${escapeHtml(stall.branch)}</span>`
      : "";

/**
 * One stuck agent: the Stuck symbol, the issue (its title opens it), whose
 * account and how long with no activity, its fix, what it last said, and
 * what it left to pick up from. Its one press, Release, trails the row and
 * drops under the words on a phone. Wake joins it there when the console can
 * wake a session (#7052).
 */
function stuckRow(stall: StuckRow & { fix: StuckItem["fix"] }, viewer: Viewer, back: string, now: Date): string {
  const title = stall.title ?? `Issue #${stall.number}`;
  const said = stall.said ? `“${escapeHtml(stall.said)}”` : (STATE_SAID[stall.state ?? ""] ?? "");
  const who = stall.lastBy ? `<span class="who">${face(stall.lastBy, true, true, true)}</span>` : "";
  return (
    `<div class="r t top ac" id="stall-${stall.number}">${status("wt", START_WORD.stuck)}` +
    `<div class="bx"><a class="tt el" href="${hrefOf({ isPull: false, number: stall.number })}">${escapeHtml(title)}</a>` +
    `<div class="mt mid gap">${who}<span><span class="mono">#${stall.number}</span>${stall.lastBy ? ` · ${escapeHtml(stall.lastBy)}` : ""} · No activity for ${quietFor(stall.lastActivityAt, now)} · ${nextFix(stall.fix)}${leftBehind(stall)}</span></div>` +
    (said ? `<div class="mt">${said}</div>` : "") +
    `<div class="mt">${releaseWords(stall, now)}</div></div>` +
    `<div class="ra">${releaseButton(stall.number, viewer, back)}</div></div>`
  );
}

/** "Next: Fix conflicts": a stuck row's fix, as words. The press is on the row (Release) or on the pull request's own page (its Fix button). */
const nextFix = (fix: StuckItem["fix"]) => `Next: ${FIX_WORD[fix]}`;

/** One stuck pull request: nobody is on it, and it has a conflict or failed checks. Its title opens it, where its Fix button is. */
const stuckPullRow = (pull: Extract<StuckItem, { kind: "pull" }>, now: Date) =>
  `<div class="r t top" id="pull-${pull.number}">${status("bad", START_WORD.stuck)}` +
  `<div class="bx"><a class="tt el" href="${hrefOf({ isPull: true, number: pull.number })}">${escapeHtml(pull.title)}</a>` +
  `<div class="mt mid gap"><span>Pull request <span class="mono">#${pull.number}</span> · ${escapeHtml(pull.why)} · No activity for ${quietFor(pull.changedAt, now)} · ${nextFix(pull.fix)}</span></div></div></div>`;

/** One claim whose account is out of usage: nothing to press, it goes on when the usage is back. */
const usageRow = (one: OutOfUsage) =>
  `<div class="r t top" id="usage-${one.number}">${status("idle", ACCOUNT_WORD.out_of_usage)}` +
  `<div class="bx"><a class="tt el" href="${hrefOf({ isPull: false, number: one.number })}">${escapeHtml(one.title)}</a>` +
  `<div class="mt mid gap"><span class="who">${face(one.account, true, true, true)}</span><span><span class="mono">#${one.number}</span> · ${escapeHtml(one.account)} · ${ACCOUNT_WORD.out_of_usage} until ${escapeHtml(clock(one.until))}` +
  `${leftBehind({ pull: one.pull, branch: null })}</span></div></div></div>`;

/**
 * Stuck (#7173, #7175): every stuck claim, longest first, each with Release,
 * then every stuck pull request. It is where the Roadmap's Stuck tile and
 * each epic's "N stuck" chip lead, and the tile's number is this page's row
 * count: both are `stuckNow`. Under it, the claims that only wait for an
 * account's usage to come back, which are not stuck and carry no press.
 */
export function stallsPage(viewer: Viewer, data: StallsData, now: Date): string {
  const back = stallsHref(data.epic?.number);
  const under = data.epic
    ? ` under <a href="${hrefOf({ isPull: false, number: data.epic.number })}">${data.epic.title ? `${escapeHtml(data.epic.title)} ` : ""}<span class="mono">#${data.epic.number}</span></a>`
    : "";
  const all = data.epic ? `<a href="${STALLS_PATH}">All stuck</a>` : "";
  const header = `<a class="ib bk" href="/roadmap" aria-label="Back to roadmap" title="Back to roadmap">${icon("back")}</a>` + heading(START_WORD.stuck);
  const stuck =
    `<section class="st" id="stuck"><div class="sec"><span class="el">${START_WORD.stuck}${under}</span> <span class="n">${count(data.rows.length)}</span>${all}</div>` +
    `<div class="grp">${data.rows.length ? data.rows.map((item) => (item.kind === "claim" ? stuckRow(item, viewer, back, now) : stuckPullRow(item, now))).join("") : emptyRow(data.epic ? "Nothing under it is stuck." : "Nothing is stuck.")}</div></section>`;
  const usage = rowsSection("usage", ACCOUNT_WORD.out_of_usage, { total: data.usage.length, rows: data.usage }, usageRow);
  // The Roadmap stays the lit place: this page is one step in from it.
  return shell("/roadmap", viewer, START_WORD.stuck, header, `<div class="stack">${stuck}${usage}</div>`);
}
