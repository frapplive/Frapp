/**
 * "Needs you": every decision card that waits for an answer (src/cards.ts),
 * from every account, newest first, with the answered ones folded away
 * under a count. Home shows the first few of the reader's own above
 * everything else that waits on them.
 *
 * A card leads with the one thing that matters, its question, then the
 * answers as buttons: one press answers it. Who asked, on which issue, and
 * the plan's words are smaller and lower.
 */

import { answerOf, ANSWER_MOST, mayAnswer, type Answerer, type Card } from "../cards.js";
import type { Session } from "../sessions.js";
import { hrefOf } from "../work.js";
import { markdown } from "./markdown.js";
import { agoInline, count, emptyRow, escapeHtml, face, heading, post, shell, status } from "./pages.js";

export const CARDS_PATH = "/needs-you";
/** How many cards Home shows before it sends the reader to the list. */
export const HOME_CARDS = 3;

/** Where an answer was sent from, and so where its answer lands. */
export type CardsFrom = "list" | "home";

interface Drawn {
  session: Session;
  person: Pick<Answerer, "githubId" | "owner">;
  now: Date;
  from: CardsFrom;
  /** What was not done about one card, said on it. */
  problem?: { card: number; words: string } | undefined;
}

const issueLink = (card: Card) => `<a href="${hrefOf({ isPull: false, number: card.issue })}">Issue <span class="mono">#${card.issue}</span></a>${card.title ? ` · ${escapeHtml(card.title)}` : ""}`;

/** One card that waits: the question, the answers, then who asked and the plan. */
function openCard(card: Card, drawn: Drawn): string {
  const can = mayAnswer(card, drawn.person);
  const action = `${CARDS_PATH}/${card.id}/answer`;
  const from = `<input type="hidden" name="from" value="${drawn.from}">`;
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
    ? post(drawn.session, action, from + options, ' class="cop" data-once') +
      post(
        drawn.session,
        action,
        from +
          `<textarea class="ta" name="text" rows="1" required maxlength="${ANSWER_MOST}" placeholder="Something else: your own answer" aria-label="Something else: your own answer to card ${card.id}"></textarea>` +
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
    `<div class="mt mid gap">${status("wt", "Waiting for an answer")}<span class="who">${face(card.byLabel, true, true)}</span>` +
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
}

export function needsYouPage(session: Session, data: NeedsYou, drawn: Omit<Drawn, "session" | "from">): string {
  const lead = `<div class="sec lead">Waiting for an answer${data.open.length ? ` <span class="n">${count(data.open.length)}</span>` : ""}</div>`;
  const waiting = data.open.length
    ? openCards(data.open, { ...drawn, session, from: "list" })
    : `<div class="grp"><div class="r">${status("ok", "Nothing waiting")}<span class="mu">No card is waiting for an answer.</span></div></div>`;
  const folded = data.answered.total
    ? `<details class="cdn st" id="answered"><summary class="sec">Answered <span class="n">${count(data.answered.total)}</span></summary>` +
      `<div class="grp">${data.answered.cards.map((card) => answeredRow(card, drawn.now)).join("") || emptyRow("None.")}</div>` +
      (data.answered.total > data.answered.cards.length ? `<p class="note">The newest ${count(data.answered.cards.length)}.</p>` : "") +
      `</details>`
    : "";
  const said = data.said ? `<div class="grp"><div class="r" role="alert">${status("bad", "Not done")}<span class="fx">${escapeHtml(data.said)}</span></div></div>` : "";
  // Home's row in the sidebar stays lit: this is the top of Home, read at length.
  return shell("/needs-you", session, "Needs you", heading("Needs you"), `<div class="mid fl"><span class="fx"></span><a href="/hub">Everything for you</a></div>${said}${lead}<div class="stack">${waiting}${folded}</div>`);
}

/** Home's first section: the reader's own cards, the first few, and the way to the rest. Nothing when none waits. */
export function homeCards(cards: readonly Card[], total: number, drawn: Omit<Drawn, "from">): string {
  if (!total) return "";
  const more = total > cards.length ? `Show all ${count(total)}` : "Answered ones";
  return `<section class="st"><div class="sec">Needs you <span class="n">${count(total)}</span><a href="${CARDS_PATH}">${more}</a></div>${openCards(cards, { ...drawn, from: "home" })}</section>`;
}
