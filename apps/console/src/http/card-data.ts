/**
 * A decision card as every page draws it (web/kit/card.tsx): an agent's question or a plan, with every word it shows. A
 * plan's card is reviewed on its issue's row of Work (#7420), any other card is answered on its own row of Work's Needs
 * you (#7600, which folded the Inbox in), and an agent's page (#7402, agents-data.ts) draws its plan's card too, so every
 * place draws one card the same way.
 */

import { answerOf, mayAnswer, type Card, type ChangeState } from "../cards.js";
import { OPTION_LEADS_WORD, type Symbol } from "../facts.js";
import type { Person } from "../home.js";
import { GIVE_BACK_MINUTES, noDeepWords } from "../starts.js";
import { hrefOf } from "../work.js";
import { WORK_PATH, workCardHref, workIssueHref, type DecisionCard } from "../../web/routes.js";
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

/** On a plan whose issue's brief has a claims table it sent none for (#7617). */
export const CLAIMS_MISSING_WORDS = "The brief has claims to check, and this plan sent none: read the plan for what it found.";

/** On an `ask` card whose agent did not stop to wait (#6887). */
export const CARRY_ON_WORDS = "The agent carries on with the recommended answer until you pick.";

/**
 * Where a press on an option leads: a building option's yes lines up its build on the Work page; on an `ask` card (#6887 step
 * 2b) the answer is handed to the agent that asked, or starts one that carries on when that agent has stopped; any
 * other starts nothing.
 */
const optionLeads = (card: Pick<Card, "planId" | "issue" | "onAnswer" | "carryOn" | "givesGo">, option: Card["options"][number]) => {
  // A yes to a plan whose work is its steps is also their plans' go (goes.ts, #7017): said before the press.
  if (option.builds && card.planId !== null) return card.givesGo ? OPTION_LEADS_WORD.go : OPTION_LEADS_WORD.build;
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

/** One open card, with every word it shows, for a reader who may answer it or, on an agent's page (#7402), may not. */
export function cardView(card: Card, reader: Pick<Person, "githubId" | "owner"> | null = null): DecisionCard {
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
    claims: card.claims.map((row) => ({ n: row.n, claim: row.claim, verdict: row.verdict, evidence: row.evidence })),
    claimsMissing: card.claimsMissing && !card.claims.length ? CLAIMS_MISSING_WORDS : null,
    changes: card.facts.changes.map((change) => ({ what: change.what, now: changeSide(change.now, change.nowState), after: changeSide(change.after, change.afterState) })),
    youWillSee: card.facts.youWillSee,
    size: sizeTiles(card),
    // The recommended answer first; `value` keeps its place on the card, which is what an answer names.
    options: card.options
      .map((option, index) => ({ value: index + 1, label: option.label, effect: option.effect, recommended: option.recommended, builds: option.builds && card.planId !== null, leads: optionLeads(card, option) }))
      .sort((a, b) => Number(b.recommended) - Number(a.recommended)),
    planHtml: card.planBody ? markdown(card.planBody) : null,
    answeredBy: reader && !mayAnswer(card, reader) ? `${card.byLogin}, whose account asked, or the owner answers this.` : null,
    // A build's depth (#7010), switchable on the card while some account has a deep task.
    depth: card.planId !== null && card.options.some((option) => option.builds) ? { recommended: card.planDepth, deepOff: card.deepReady ? null : noDeepWords(null) } : null,
  };
}

/** What an answered card says of its answer, in a line: "Picked in chat: …, relayed by …" when a chat passed it on (#7019). */
export function answerLine(card: Card): string {
  const { picked, text } = answerOf(card);
  const relayed = card.relayedBy ? `, relayed by ${card.relayedBy.label}` : "";
  if (picked) return card.relayedBy ? `Picked in chat: ${picked}${relayed}` : picked;
  if (text) {
    const words = text.length > 160 ? `${text.slice(0, 160)}…` : text;
    return card.relayedBy ? `Answered in chat: ${words}${relayed}` : `Something else: ${words}`;
  }
  return "Built from the issue's page";
}

/** The most of a person's relayed words an answered row shows; the card keeps them whole. */
const SAID_SHOWN = 160;

/**
 * What the person said in the chat whose answer was passed on (#7019), as an answered row draws it: a link to their
 * message when `said` is an https address, else their words, cut short. Null when nothing was said.
 */
export function saidOf(card: Pick<Card, "said">): { href: string } | { words: string } | null {
  const said = card.said?.trim();
  if (!said) return null;
  if (/^https:\/\/\S+$/.test(said)) {
    try {
      return { href: new URL(said).href };
    } catch {
      // Not an address after all: shown as the words it is.
    }
  }
  return { words: said.length > SAID_SHOWN ? `${said.slice(0, SAID_SHOWN)}…` : said };
}

/**
 * Where a link to a card leads (#7385), one rule for every page that links to one: for a reader who may answer it, where
 * Work draws it (a plan reviewed on its issue's row, any other card on its own row of Needs you); for anyone else, who
 * would find no card there, the asking agent's page when there is one (it draws the card read-only), else the issue.
 */
export function cardHref(
  card: { id: number | null; issue: number; onIssueRow: boolean; byGithubId: number | null },
  reader: Pick<Person, "githubId" | "owner">,
  agentPage: string | null = null,
): string {
  if (card.byGithubId !== null && mayAnswer({ byGithubId: card.byGithubId }, reader)) return card.onIssueRow ? workIssueHref(card.issue) : card.id !== null ? workCardHref(card.id) : WORK_PATH;
  return agentPage ?? hrefOf({ isPull: false, number: card.issue });
}
