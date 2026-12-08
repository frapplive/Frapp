/**
 * What the React Inbox reads (#7180, web/pages/inbox.tsx): the cards that
 * wait on the reader, split into plans and other decisions, and the steps
 * only their hands can do, each with every word it shows. The agent page's
 * card (card-pages.ts `cardSection`) draws the same size tiles and the same
 * given-back line from here. Its answers still say "Starts the build" where
 * the Inbox says "Opens its Queue row", since a press there comes back to
 * the agent's page; that card moves to React with the Agents page.
 */

import type { WorkingAgent } from "../agent-talk.js";
import { answerOf, type Card, type ChangeState } from "../cards.js";
import { agoInline } from "./pages.js";
import { INBOX_WORD, OPTION_LEADS_WORD, STATE_WORD, type Symbol } from "../facts.js";
import { fixPlace, mayGrant, type Gap } from "../gaps.js";
import { WAITING_WORD, type Person, type Waiting } from "../home.js";
import { GIVE_BACK_MINUTES } from "../starts.js";
import { hrefOf, type IssueRow } from "../work.js";
import type { AnsweredData, InboxCard, InboxData, InboxHand } from "../../web/routes.js";
import { markdown } from "./markdown.js";
import { count } from "./text.js";

/** The symbol each state of a change is drawn with, and its word, which is the symbol's name. */
export const CHANGE_SYMBOL: Record<ChangeState, { symbol: Symbol; word: string }> = {
  conflict: { symbol: "bad", word: "Conflict" },
  failing: { symbol: "bad", word: "Failing" },
  running: { symbol: "run", word: "Running" },
  green: { symbol: "ok", word: "Green" },
  queued: { symbol: "wt", word: "In the queue" },
  merged: { symbol: "mg", word: "Merged" },
  none: { symbol: "off", word: "None" },
};

const WHERE_WORD = { console: "Console only", members: "Members' app" } as const;

/**
 * A card's size as tiles: files, lines (with what was added and taken out when a pull request was read), migrations,
 * and where it lands. A pull request read from GitHub says its own size; the plan's estimate is for work not yet in one.
 */
export function sizeTiles(card: Pick<Card, "facts" | "pull">): { value: string; word: string; split?: { added: number; removed: number } }[] {
  const size = card.facts.size;
  const pull = card.pull;
  const read = pull && pull.additions !== null && pull.deletions !== null ? { added: pull.additions, removed: pull.deletions } : null;
  const files = read ? (pull?.files ?? null) : (size?.files ?? null);
  const lines = read ? read.added + read.removed : (size?.lines ?? null);
  return [
    ...(files !== null ? [{ value: count(files), word: files === 1 ? "File" : "Files" }] : []),
    ...(lines !== null ? [{ value: count(lines), word: "Lines", ...(read ? { split: read } : {}) }] : []),
    ...(size?.migrations !== null && size?.migrations !== undefined ? [{ value: count(size.migrations), word: size.migrations === 1 ? "Migration" : "Migrations" }] : []),
    ...(size?.where ? [{ value: WHERE_WORD[size.where], word: "Where" }] : []),
  ];
}

/** On a card opened again because its build never checked in (#7087, starts.ts `giveBack`): what happened, so a press is not taken for a second build. */
export const returnedWords = (card: Pick<Card, "returned" | "state">): string | null =>
  card.returned && card.state === "open"
    ? `Build ${card.returned.start} never ran${card.returned.account ? ` in ${card.returned.account}` : ""} (no check-in in ${GIVE_BACK_MINUTES} min). The plan waits again.`
    : null;

/** On an `ask` card whose agent did not stop to wait (#6887). */
export const CARRY_ON_WORDS = "The agent carries on with the recommended answer until you pick.";

/** Where a press on an option leads: a building option's yes opens its row of the Queue, and any other starts nothing. */
export const optionLeads = (card: Pick<Card, "planId">, option: Card["options"][number]) => (option.builds && card.planId !== null ? OPTION_LEADS_WORD.build : OPTION_LEADS_WORD.none);

const changeSide = (label: string, state: ChangeState | null) => ({ label, mark: state ? CHANGE_SYMBOL[state] : null });

/** One open card, with every word the Inbox shows on it. */
export function inboxCard(card: Card): InboxCard {
  const pull = card.pull;
  return {
    id: card.id,
    issue: card.issue,
    title: card.title,
    issueHref: hrefOf({ isPull: false, number: card.issue }),
    headline: card.facts.outcome ?? card.question,
    question: card.question,
    by: card.byLabel,
    askedAt: card.askedAt.toISOString(),
    reason: card.reason,
    returned: returnedWords(card),
    carryOn: card.planId === null && card.carryOn ? CARRY_ON_WORDS : null,
    pull: pull ? { number: pull.number, href: hrefOf({ isPull: true, number: pull.number }), added: pull.additions, removed: pull.deletions } : null,
    changes: card.facts.changes.map((change) => ({ what: change.what, now: changeSide(change.now, change.nowState), after: changeSide(change.after, change.afterState) })),
    youWillSee: card.facts.youWillSee,
    size: sizeTiles(card).map(({ value, word }) => ({ value, word })),
    // The recommended answer first; `value` keeps its place on the card, which is what an answer names.
    options: card.options
      .map((option, index) => ({ value: index + 1, label: option.label, effect: option.effect, recommended: option.recommended, builds: option.builds && card.planId !== null, leads: optionLeads(card, option) }))
      .sort((a, b) => Number(b.recommended) - Number(a.recommended)),
    planHtml: card.planBody ? markdown(card.planBody) : null,
  };
}

/** An agent waiting on the reader: its work, its account and what is true of it, leading to its page. */
const agentHand = (agent: WorkingAgent, now: Date): InboxHand => ({
  key: `agent-${agent.id}`,
  title: agent.work?.title ?? agent.title ?? (agent.workingOn === null ? "No issue named" : `Issue #${agent.workingOn}`),
  detail: [agent.label, ...(agent.workingOn === null ? [] : [`#${agent.workingOn}`]), `last call ${agoInline(agent.lastSeenAt, now)}`].join(" · "),
  symbol: agent.summary.symbol,
  word: agent.summary.words,
  href: `/agents/${agent.id}`,
  grant: null,
});

/** A gap only the reader can grant: who cannot reach what, what for, and where it is put right; "Granted" when they may press it. */
const gapHand = (gap: Gap, person: Pick<Person, "githubId" | "owner">, now: Date): InboxHand => ({
  key: `gap-${gap.id}`,
  title: `${gap.label} cannot reach ${gap.what}`,
  detail: [`Needed for: ${gap.neededFor}`, fixPlace(gap.kind), gap.reports > 1 ? `${count(gap.reports)} reports, the newest ${agoInline(gap.lastAt, now)}` : agoInline(gap.lastAt, now)].join(" · "),
  symbol: gap.couldGoOn ? "wt" : "bad",
  word: gap.couldGoOn ? "Went on without it" : "Stopped by it",
  href: gap.issue !== null ? hrefOf({ isPull: false, number: gap.issue }) : null,
  grant: mayGrant(gap, person) ? gap.id : null,
});

/** A `[human]` issue that is the reader's: only their hands can do it. */
const byHandHand = (issue: IssueRow): InboxHand => ({
  key: `issue-${issue.number}`,
  title: issue.title,
  detail: [`#${issue.number}`, STATE_WORD[issue.state], ...(issue.priority ? [issue.priority] : [])].join(" · "),
  symbol: "hand",
  word: WAITING_WORD.by_hand,
  href: hrefOf({ isPull: false, number: issue.number }),
  grant: null,
});

/** The whole Inbox for one reader: the open cards they may answer, newest first, and what else waits on them alone (home.ts `INBOX_KINDS`). */
export function inboxData(open: readonly Card[], waiting: Pick<Waiting, "agents" | "gaps" | "by_hand">, answered: number, person: Pick<Person, "githubId" | "owner">, now: Date): InboxData {
  const cards = open.map(inboxCard);
  return {
    words: INBOX_WORD,
    plans: cards.filter((_, index) => open[index]?.planId !== null),
    decisions: cards.filter((_, index) => open[index]?.planId === null),
    hands: [...waiting.agents.rows.map((agent) => agentHand(agent, now)), ...waiting.gaps.rows.map((gap) => gapHand(gap, person, now)), ...waiting.by_hand.rows.map(byHandHand)],
    answered,
  };
}

/** What an answered card says of its answer, in a line. */
function answerLine(card: Card): string {
  const { picked, text } = answerOf(card);
  if (picked) return picked;
  if (text) return `Something else: ${text.length > 160 ? `${text.slice(0, 160)}…` : text}`;
  return "Built from the issue's page";
}

/** The newest answered cards, one row each: the question, the answer, and who, on which issue, when. */
export function answeredData(answered: { total: number; cards: readonly Card[] }, now: Date): AnsweredData {
  return {
    title: INBOX_WORD.answered,
    total: answered.total,
    cards: answered.cards.map((card) => ({
      id: card.id,
      question: card.question,
      answer: answerLine(card),
      detail: [
        ...(card.answeredBy ? [card.answeredBy] : []),
        `${card.byLabel} asked`,
        `#${card.issue}${card.title ? ` ${card.title}` : ""}`,
        ...(card.answeredAt ? [agoInline(card.answeredAt, now)] : []),
      ].join(" · "),
      issueHref: hrefOf({ isPull: false, number: card.issue }),
    })),
  };
}
