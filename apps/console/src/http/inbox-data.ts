/**
 * What the React Inbox reads (#7180, web/pages/inbox.tsx): the decisions
 * that wait on the reader and the steps only their hands can do, each with
 * every word it shows. A plan's card is not the Inbox's: it is reviewed on
 * its row of the Work page (#7420, work-data.ts). That row, and an agent's
 * page (#7402, agents-data.ts), draw a card from `inboxCard` too, so every
 * place draws one card the same way (web/kit/card.tsx).
 */

import { workTitle, type WorkingAgent } from "../agent-talk.js";
import { answerOf, isWorkPlan, mayAnswer, type Card, type ChangeState } from "../cards.js";
import { agoInline } from "./pages.js";
import { INBOX_WORD, OPTION_LEADS_WORD, STATE_WORD, type Symbol } from "../facts.js";
import { fixPlace, mayGrant, type Gap } from "../gaps.js";
import { WAITING_WORD, type Person, type Waiting } from "../home.js";
import { GIVE_BACK_MINUTES } from "../starts.js";
import { hrefOf, type IssueRow } from "../work.js";
import { agentHref, type AnsweredData, type InboxCard, type InboxData, type InboxHand } from "../../web/routes.js";
import { markdown } from "./markdown.js";
import { count } from "./text.js";

/** The symbol each state of a change is drawn with, and its word, which is the symbol's name. */
const CHANGE_SYMBOL: Record<ChangeState, { symbol: Symbol; word: string }> = {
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
function sizeTiles(card: Pick<Card, "facts" | "pull">): { value: string; word: string }[] {
  const size = card.facts.size;
  const pull = card.pull;
  const read = pull && pull.additions !== null && pull.deletions !== null ? { added: pull.additions, removed: pull.deletions } : null;
  const files = read ? (pull?.files ?? null) : (size?.files ?? null);
  const lines = read ? read.added + read.removed : (size?.lines ?? null);
  return [
    ...(files !== null ? [{ value: count(files), word: files === 1 ? "File" : "Files" }] : []),
    ...(lines !== null ? [{ value: count(lines), word: "Lines" }] : []),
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
/** A building option's lead on a plan whose yes is a go for its steps' plans (#7017). */
export const GO_LEADS_WORD = "Builds it, and lets its steps' plans build on this go";

export const CARRY_ON_WORDS = "The agent carries on with the recommended answer until you pick.";

/**
 * Where a press on an option leads: a building option's yes lines up its build on the Work page; on an `ask` card (#6887 step
 * 2b) the answer is handed to the agent that asked, or starts one that carries on when that agent has stopped; any
 * other starts nothing.
 */
const optionLeads = (card: Pick<Card, "planId" | "issue" | "onAnswer" | "carryOn" | "givesGo">, option: Card["options"][number]) => {
  // A yes to a plan whose work is its steps is also their plans' go (goes.ts, #7017): said before the press.
  if (option.builds && card.planId !== null) return card.givesGo ? GO_LEADS_WORD : OPTION_LEADS_WORD.build;
  // The agent already went on with its recommended option: picking it hands nothing over and starts nothing (cards.ts `resume`).
  if (card.planId === null && card.carryOn && option.recommended) return OPTION_LEADS_WORD.none;
  if (card.planId === null && card.onAnswer === "starts") return `Starts an agent on #${card.issue} to carry on`;
  if (card.planId === null && card.onAnswer === "hands") return "Hands the answer to the agent";
  return OPTION_LEADS_WORD.none;
};

/** What became of an answered `ask` card's answer (#6887 step 2b), or null when nothing is left to say. */
export const resumeLine = (card: Pick<Card, "planId" | "resumed" | "resumeWaiting" | "answerHandedAt" | "state">): string | null => {
  if (card.planId !== null || card.state !== "answered") return null;
  if (card.resumed) return `Resumed in ${card.resumed.account}`;
  if (card.resumeWaiting) return "Its resume waits in the start queue";
  return card.answerHandedAt === null ? "Waits for the asker's next check-in" : null;
};

const changeSide = (label: string, state: ChangeState | null) => ({ label, mark: state ? CHANGE_SYMBOL[state] : null });

/** One open card, with every word the Inbox shows on it, for a reader who may answer it or, on an agent's page (#7402), may not. */
export function inboxCard(card: Card, reader: Pick<Person, "githubId" | "owner"> | null = null): InboxCard {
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
    size: sizeTiles(card),
    // The recommended answer first; `value` keeps its place on the card, which is what an answer names.
    options: card.options
      .map((option, index) => ({ value: index + 1, label: option.label, effect: option.effect, recommended: option.recommended, builds: option.builds && card.planId !== null, leads: optionLeads(card, option) }))
      .sort((a, b) => Number(b.recommended) - Number(a.recommended)),
    planHtml: card.planBody ? markdown(card.planBody) : null,
    answeredBy: reader && !mayAnswer(card, reader) ? `${card.byLogin}, whose account asked, or the owner answers this.` : null,
  };
}

/** An agent waiting on the reader: its work, its account and what is true of it, leading to its page. */
const agentHand = (agent: WorkingAgent, now: Date): InboxHand => ({
  key: `agent-${agent.id}`,
  title: workTitle(agent),
  detail: [agent.label, ...(agent.workingOn === null ? [] : [`#${agent.workingOn}`]), `last call ${agoInline(agent.lastSeenAt, now)}`].join(" · "),
  symbol: agent.summary.symbol,
  word: agent.summary.words,
  href: agentHref(agent.id),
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

/**
 * The whole Inbox for one reader: the open decisions they may answer, newest first, and what else waits on them alone
 * (home.ts `INBOX_KINDS`). A plan's card has a row on the Work page instead (#7420), so it is counted and drawn there.
 */
export function inboxData(open: readonly Card[], waiting: Pick<Waiting, "agents" | "gaps" | "by_hand">, answered: number, person: Pick<Person, "githubId" | "owner">, now: Date): InboxData {
  return {
    words: INBOX_WORD,
    decisions: open.filter((card) => !isWorkPlan(card)).map((card) => inboxCard(card)),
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
        ...(resumeLine(card) ? [resumeLine(card) as string] : []),
        `#${card.issue}${card.title ? ` ${card.title}` : ""}`,
        ...(card.answeredAt ? [agoInline(card.answeredAt, now)] : []),
      ].join(" · "),
      issueHref: hrefOf({ isPull: false, number: card.issue }),
    })),
  };
}
