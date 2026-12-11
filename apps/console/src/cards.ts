/**
 * Decision cards: a question an agent has for a person, with two to four
 * answers to pick from, one of them recommended, and always the person's own
 * words as another answer ("Something else"). Every open card is in one
 * list, Work (web/pages/work.tsx) and `list_cards`, so a person
 * answers in one press instead of opening each issue's page.
 *
 * A plan is posted with a card (starts.ts writes the two in one step). An
 * option that `builds` is the yes to that plan's words: picking it starts
 * the build through the start queue (queue.ts) and `starts.start`, with the guards that has for every
 * build (one plan's words, a replaced plan refused, the session that asked
 * refused). A yes for a plan whose build is already in the queue is not an
 * error (#7187): the card closes as answered, and nothing new is queued. Any
 * other answer starts nothing: the plan can still be built from its issue's
 * page, and its build row no longer waits for a yes (plan-standing.ts). The build reads what was picked, and any words typed, with its
 * plan (`get_plan`).
 *
 * Who answers: the person whose Claude account asked, or the owner. Never
 * the session that asked.
 */

import { audit, type Actor } from "./audit.js";
import { jsonOf, pickedLabel, quietAnswers, RESUME_HELD, resumeChecked, resumeTarget } from "./card-answers.js";
import type { Db } from "./db.js";
import { clean as withoutControls, NotAllowed, NotValid } from "./github-act.js";
import { buildInLine, NO_BUILD_REASON } from "./plan-standing.js";
import { holdsSecret, NOT_RECORDED, withoutSecretShapes } from "./secret-shapes.js";
import { sessionIdIn } from "./session-key.js";
import type { Queue } from "./queue.js";
import { NotStarted, notStartable, type Depth, type Placed, type PlanCard } from "./starts.js";
import { onHoldWords } from "./hold-words.js";
import { item as readItem } from "./work.js";
import { recordGo } from "./goes.js";

type CardOption = PlanCard["options"][number];

const OPTIONS_FEWEST = 2;
export const OPTIONS_MOST = 4;
/** A label is the words on a button. */
export const LABEL_MOST = 40;
const QUESTION_MOST = 200;
const EFFECT_MOST = 240;
const REASON_MOST = 240;
/** What a person types under "Something else". */
export const ANSWER_MOST = 2_000;

/** The answers a plan gets when its author names none. 0009_cards.sql gives the plans that waited before it the same words. */
const PLAN_DEFAULT: Pick<PlanCard, "options" | "reason"> = {
  options: [
    { label: "Build it", effect: "Starts an agent that does the work of this plan and opens a pull request.", recommended: true, builds: true },
    { label: "Hold", effect: "Starts nothing. The plan stays waiting on its issue.", recommended: false, builds: false },
  ],
  reason: "The plan's author named no other choice.",
};

/** A card as an agent sends it, before it is checked. */
interface CardAsk {
  question?: string | undefined;
  options?: readonly { label: string; effect: string; recommended?: boolean | undefined; builds?: boolean | undefined }[] | undefined;
  reason?: string | undefined;
}

/** One line of what is kept: no control character, no line break, nothing shaped like a secret. */
const clean = (text: string) => withoutSecretShapes(withoutControls(text).replace(/\s+/g, " ").trim(), NOT_RECORDED);

/**
 * The options and reason a card carries, checked, for a plan's card and an
 * `ask` card alike. Refused: fewer than two or more than four options,
 * anything but exactly one recommended, a label over 40 characters, an
 * option that says nothing of what it does, two with one label, and a
 * recommendation without its reason. What is kept has anything shaped like
 * a secret blanked, as the call log does.
 */
function checkOptions(ask: CardAsk & { options: NonNullable<CardAsk["options"]> }): Pick<PlanCard, "options" | "reason"> & { options: CardOption[] } {
  if (ask.options.length < OPTIONS_FEWEST || ask.options.length > OPTIONS_MOST) throw new NotValid(`A card has ${OPTIONS_FEWEST} to ${OPTIONS_MOST} options. A person can always type something else, so that is not one of them.`);
  const options = ask.options.map((option, index): CardOption => {
    const label = clean(option.label);
    const effect = clean(option.effect);
    if (!label) throw new NotValid(`Option ${index + 1} has no label.`);
    if (label.length > LABEL_MOST) throw new NotValid(`Option ${index + 1}'s label is too long: the most is ${LABEL_MOST} characters. It is the words on a button.`);
    if (!effect) throw new NotValid(`Option ${index + 1} does not say what happens if it is picked.`);
    if (effect.length > EFFECT_MOST) throw new NotValid(`Option ${index + 1} says too much about what it does: one sentence, ${EFFECT_MOST} characters at most.`);
    return { label, effect, recommended: option.recommended === true, builds: option.builds === true };
  });
  if (new Set(options.map((option) => option.label.toLowerCase())).size < options.length) throw new NotValid("Two options have the same label.");
  if (options.filter((option) => option.recommended).length !== 1) throw new NotValid("Mark exactly one option as recommended.");
  const reason = clean(ask.reason ?? "");
  if (!reason) throw new NotValid('Say in one line why that option is the one you recommend ("recommended_because").');
  if (reason.length > REASON_MOST) throw new NotValid(`The reason is too long: one line, ${REASON_MOST} characters at most.`);
  return { options, reason };
}

const checkQuestion = (question: string) => {
  if (question.length > QUESTION_MOST) throw new NotValid(`The question is too long: the most is ${QUESTION_MOST} characters. About twelve words reads best.`);
  return question;
};

/**
 * The card a plan on `issue` is posted with: what its author sent, checked
 * (`checkOptions`), or the default pair when it named no options. Also
 * refused: options none of which builds (a plan's card that could start
 * nothing would fold away on a press and leave its plan waiting unseen).
 */
export function planCard(issue: number, ask: CardAsk = {}, { mayBuildNothing = false } = {}): PlanCard {
  const question = checkQuestion(clean(ask.question ?? "") || `Build the plan for #${issue}?`);
  if (!ask.options?.length) {
    if (ask.reason?.trim()) throw new NotValid('"recommended_because" is the reason for one of your own options. Name the options, or leave it out.');
    return { question, ...PLAN_DEFAULT };
  }
  const { options, reason } = checkOptions({ ...ask, options: ask.options });
  // An investigation's finding (#7059) may rightly need no build at all: a re-run, a setting at the provider, a stale alert.
  if (!mayBuildNothing && !options.some((option) => option.builds)) throw new NotValid('No option starts the build. Set "builds" to true on each option that is a yes to this plan; the others start nothing.');
  return { question, options, reason };
}

/**
 * An `ask` card (#6887): any question an agent has for a person that is not
 * a plan. Its question is the agent's own (there is no default), its options
 * are checked as a plan's are, and none of them may build: an `ask` card
 * starts nothing, and the migration refuses one that would (0037).
 */
export function askCard(ask: CardAsk): PlanCard {
  const question = checkQuestion(clean(ask.question ?? ""));
  if (!question) throw new NotValid("Say what you are asking, in about twelve words.");
  if (!ask.options?.length) throw new NotValid(`Give ${OPTIONS_FEWEST} to ${OPTIONS_MOST} options, one of them recommended. A person can always type something else.`);
  if (ask.options.some((option) => option.builds)) throw new NotValid('An ask card starts nothing, so no option "builds". A build is asked for with a plan (post_plan).');
  return { question, ...checkOptions({ ...ask, options: ask.options }) };
}

// ── What a plan says will change (#7054) ─────────────────────────────────────

/** The states a change's side is drawn with, each one of the console's status symbols (http/card-data.ts `CHANGE_SYMBOL`). */
export const CHANGE_STATES = ["conflict", "failing", "running", "green", "queued", "merged", "none"] as const;
export type ChangeState = (typeof CHANGE_STATES)[number];
export const OUTCOME_MOST = 100;
export const CHANGES_MOST = 6;
/** Each side of a change, and what it names: a short label, never a sentence. */
export const SIDE_MOST = 40;
export const SEE_MOST = 3;
export const SEE_LINE_MOST = 60;
export const WHERE = ["console", "members"] as const;

export interface PlanChange {
  what: string;
  now: string;
  after: string;
  nowState: ChangeState | null;
  afterState: ChangeState | null;
}

export interface PlanSize {
  files: number | null;
  lines: number | null;
  migrations: number | null;
  where: (typeof WHERE)[number] | null;
}

/** What a plan's card says will change, past its question and options. Every part is optional: a card without them keeps the layout it had. */
export interface PlanFacts {
  outcome: string | null;
  changes: PlanChange[];
  youWillSee: string[];
  pull: number | null;
  size: PlanSize | null;
}

/** The facts as an agent sends them, before they are checked. */
interface FactsAsk {
  outcome?: string | undefined;
  changes?: readonly { what: string; now: string; after: string; now_state?: string | undefined; after_state?: string | undefined }[] | undefined;
  you_will_see?: readonly string[] | undefined;
  pull?: number | undefined;
  size?: { files?: number | undefined; lines?: number | undefined; migrations?: number | undefined; where?: string | undefined } | undefined;
}

/** True when the facts say anything a card would draw. */
const saysAnything = (facts: PlanFacts) => facts.outcome !== null || facts.changes.length > 0 || facts.youWillSee.length > 0 || facts.pull !== null || facts.size !== null;

const stateOf = (sent: string | undefined, where: string): ChangeState | null => {
  if (sent === undefined) return null;
  const found = CHANGE_STATES.find((state) => state === sent);
  if (!found) throw new NotValid(`${where} is not one of: ${CHANGE_STATES.join(", ")}.`);
  return found;
};

/**
 * What a plan's card says will change, checked: an outcome of one line, at
 * most six before → after rows with short sides (a sentence is refused, so
 * the card stays something to look at), at most three short "you will see"
 * lines, the pull request, and a size. Each refusal says how to fix it.
 */
export function planFacts(ask: FactsAsk = {}): PlanFacts {
  const outcome = clean(ask.outcome ?? "") || null;
  if (outcome && outcome.length > OUTCOME_MOST) throw new NotValid(`"outcome" is too long: one line of what is true once it lands, ${OUTCOME_MOST} characters at most.`);
  const sent = ask.changes ?? [];
  if (sent.length > CHANGES_MOST) throw new NotValid(`"changes" has ${sent.length} rows; the most is ${CHANGES_MOST}. Keep the ones a person would check.`);
  const changes = sent.map((change, index): PlanChange => {
    const row = `"changes" ${index + 1}`;
    const [what, now, after] = [clean(change.what), clean(change.now), clean(change.after)];
    if (!what || !now || !after) throw new NotValid(`${row} needs "what", "now" and "after".`);
    for (const [name, value] of [["what", what], ["now", now], ["after", after]] as const) {
      if (value.length > SIDE_MOST) throw new NotValid(`${row} "${name}" is ${value.length} characters; the most is ${SIDE_MOST}. A short label, not a sentence: "Conflicts with main", not why.`);
    }
    return { what, now, after, nowState: stateOf(change.now_state, `${row} "now_state"`), afterState: stateOf(change.after_state, `${row} "after_state"`) };
  });
  const lines = (ask.you_will_see ?? []).map(clean).filter(Boolean);
  if (lines.length > SEE_MOST) throw new NotValid(`"you_will_see" has ${lines.length} lines; the most is ${SEE_MOST}.`);
  for (const [index, line] of lines.entries()) {
    if (line.length > SEE_LINE_MOST) throw new NotValid(`"you_will_see" ${index + 1} is ${line.length} characters; the most is ${SEE_LINE_MOST}, about eight words.`);
  }
  let size: PlanSize | null = null;
  if (ask.size) {
    const where = ask.size.where === undefined ? null : (WHERE.find((one) => one === ask.size?.where) ?? null);
    if (ask.size.where !== undefined && !where) throw new NotValid(`"size" "where" is not one of: ${WHERE.join(", ")}.`);
    size = { files: ask.size.files ?? null, lines: ask.size.lines ?? null, migrations: ask.size.migrations ?? null, where };
    if (Object.values(size).every((value) => value === null)) size = null;
  }
  const facts = { outcome, changes, youWillSee: lines, pull: ask.pull ?? null, size };
  // The card draws them only around an outcome, its headline: without one they would be kept and never shown.
  if (!outcome && saysAnything(facts)) throw new NotValid('"changes", "you_will_see", "pull" and "size" are drawn under an "outcome". Add one line of what is true once it lands.');
  return facts;
}

/**
 * Writes what a plan says will change onto the card it was posted with. Kept
 * apart from the card's own insert (starts.ts `planPosted`), which writes
 * the card and its plan in one step: if this fails, the card is still there
 * with the layout every card had before.
 */
export async function describePlanCard(db: Db, plan: number, facts: PlanFacts): Promise<void> {
  if (!saysAnything(facts)) return;
  await db.query("update console.agent_cards set outcome = $2, changes = $3::jsonb, you_will_see = $4::jsonb, pull = $5, size = $6::jsonb where plan_id = $1", [
    plan,
    facts.outcome,
    facts.changes.length ? JSON.stringify(facts.changes) : null,
    facts.youWillSee.length ? JSON.stringify(facts.youWillSee) : null,
    facts.pull,
    facts.size ? JSON.stringify(facts.size) : null,
  ]);
}

// ── What a plan says of its brief's claims (#7617) ──────────────────────────

/** How a plan found each row of its brief's "Already known: verify, don't redo" table (docs/guides/agent-handoff.md § What a brief holds). */
export const CLAIM_VERDICTS = ["CONFIRMED", "REFUTED", "UNCHECKED"] as const;
export type ClaimVerdict = (typeof CLAIM_VERDICTS)[number];
export const CLAIMS_MOST = 12;
/** A claim and its evidence are each one line. */
export const CLAIM_MOST = 300;
export const EVIDENCE_MOST = 300;

export interface PlanClaim {
  /** The row's number in the brief's table. */
  n: number;
  claim: string;
  verdict: ClaimVerdict;
  evidence: string;
}

/** The claims as an agent sends them, before they are checked. */
interface ClaimAsk {
  n: number;
  claim: string;
  verdict: string;
  evidence: string;
}

/**
 * A plan's claims, checked: at most twelve rows, each numbered as the brief numbers it, with one line of claim and one of
 * evidence, a verdict of CONFIRMED, REFUTED or UNCHECKED, and nothing shaped like a token or a key (refused, never stored).
 */
export function planClaims(sent: readonly ClaimAsk[] = []): PlanClaim[] {
  if (sent.length > CLAIMS_MOST) throw new NotValid(`"claims" has ${sent.length} rows; the most is ${CLAIMS_MOST}.`);
  const seen = new Set<number>();
  return sent.map((row, index) => {
    const where = `"claims" ${index + 1}`;
    if (holdsSecret(row.claim) || holdsSecret(row.evidence)) throw new NotValid(`${where} looks like it holds a token or a key. Nothing was posted. Say where the secret lives, never its value.`);
    const [claim, evidence] = [clean(row.claim), clean(row.evidence)];
    if (!claim || !evidence) throw new NotValid(`${where} needs "claim" and "evidence".`);
    if (claim.length > CLAIM_MOST) throw new NotValid(`${where} "claim" is ${claim.length} characters; the most is ${CLAIM_MOST}. One line, as the brief's table has it.`);
    if (evidence.length > EVIDENCE_MOST) throw new NotValid(`${where} "evidence" is ${evidence.length} characters; the most is ${EVIDENCE_MOST}. One line: the file and line, or the command and what it showed.`);
    const verdict = CLAIM_VERDICTS.find((one) => one === row.verdict);
    if (!verdict) throw new NotValid(`${where} "verdict" is not one of: ${CLAIM_VERDICTS.join(", ")}.`);
    if (seen.has(row.n)) throw new NotValid(`${where} repeats row ${row.n}. Each of the brief's rows is sent once.`);
    seen.add(row.n);
    return { n: row.n, claim, verdict, evidence };
  });
}

/** True when a brief's words hold its claims table: the heading docs/guides/agent-handoff.md § What a brief holds gives it. */
export const briefHasClaims = (texts: readonly (string | null)[]): boolean => texts.some((text) => text !== null && /already known:\s*verify,?\s*don['’]t redo/i.test(text));

/** The brief a plan works from: the newest comment headed "Agent brief" (oldest first in `comments`), else the issue's body. */
export const newestBrief = (body: string | null, comments: readonly string[]): string | null =>
  comments.filter((text) => /^\s*#{1,6}\s*agent brief\b/im.test(text)).at(-1) ?? body;

/** A table cell: one line, its pipes kept from closing the cell. */
const cell = (text: string) => text.replace(/\|/g, "\\|");

/** The claims as the Markdown table a plan's comment opens with, so the issue's reader sees what was checked before the plan. */
export const claimsTable = (claims: readonly PlanClaim[]): string =>
  [
    "**Claims (from the brief)**",
    "| # | Claim | Verdict | Evidence |",
    "|---|-------|---------|----------|",
    ...claims.map((row) => `| ${row.n} | ${cell(row.claim)} | ${row.verdict === "REFUTED" ? "**REFUTED**" : row.verdict} | ${cell(row.evidence)} |`),
  ].join("\n");

/**
 * Writes a plan's claims onto its card, and whether its issue's brief has a claims table the plan sent none for. Kept
 * apart from the card's own insert, as `describePlanCard` is: if this fails, the card is there without them.
 */
export async function describePlanClaims(db: Db, plan: number, claims: readonly PlanClaim[], missing: boolean): Promise<void> {
  if (!claims.length && !missing) return;
  await db.query("update console.agent_cards set claims = $2::jsonb, claims_missing = $3 where plan_id = $1", [plan, claims.length ? JSON.stringify(claims) : null, missing]);
}

/** The pull request a card is about, as the console's copy of GitHub last read it. */
export interface CardPull {
  number: number;
  state: string;
  merged: boolean;
  /** Null while its details have not been read. */
  additions: number | null;
  deletions: number | null;
  files: number | null;
}

/** A plan's card that is reviewed on its row of the Work page (#7420): any plan but an incident's finding, which is a row of its own on Work (#7600). */
export const isWorkPlan = (card: Pick<Card, "planId" | "finding">): boolean => card.planId !== null && !card.finding;

export interface Card {
  id: number;
  issue: number;
  /** The issue's title, from the console's copy of GitHub. */
  title: string | null;
  byGithubId: number;
  byLogin: string;
  /** The name of the Claude account that asked. */
  byLabel: string;
  bySession: string | null;
  planId: number | null;
  /** The plan's words, for a card about one. */
  planBody: string | null;
  /** The depth its plan recommends for the build (#7010): a build picked on it runs there unless the person switches it. Standard for any other card. */
  planDepth: Depth;
  /** True while some connected account has a deep task, so the card's build may be switched to deep (#7010). */
  deepReady: boolean;
  question: string;
  options: CardOption[];
  reason: string;
  state: "open" | "answered" | "withdrawn";
  /** The option picked, counted from 0; null when words were typed, or the yes was given elsewhere. */
  answerOption: number | null;
  answerText: string | null;
  answeredBy: string | null;
  answeredAt: Date | null;
  /** What the person said when their answer was passed on from a chat (#7019): a link to their message, or their words; null otherwise. */
  said: string | null;
  /** The agent connection that passed the answer on (answer_card), for the person it acts for; null when the person pressed it themselves. */
  relayedBy: { connectionId: number; label: string } | null;
  askedAt: Date;
  /** What its plan says will change (#7054); every part empty on a card posted without them. */
  facts: PlanFacts;
  /** What its plan found of its brief's claims (#7617), in the brief's order; empty on a card posted without them. */
  claims: PlanClaim[];
  /** True when its issue's brief has a claims table and its plan sent none (#7617). */
  claimsMissing: boolean;
  /** The pull request it is about: the one its plan named, else the newest open one that closes its issue. */
  pull: CardPull | null;
  /** The build that never checked in, when the card was opened again because of it (#7087, starts.ts `giveBack`). */
  returned: { start: number; account: string | null } | null;
  /** The epic go it was answered on (goes.ts, #7017): its build started with no person's press. Null for any other. */
  go: number | null;
  /** A yes to its plan is a go for its steps' plans (goes.ts `givesGo`): its author said so, or its issue has open sub-issues. */
  givesGo: boolean;
  /** An `ask` card's asker carries on with its recommended option until a person picks (#6887). */
  carryOn: boolean;
  /** An incident's finding, posted by an investigation's own session (investigations.ts): answered on a row of its own on Work (#7600), never its issue's row. */
  finding: boolean;
  /** The `session_…` id of the Claude session that asked, from the link it checked in with; null when it gave none. */
  askedFrom: string | null;
  /** When the session that asked was handed the answer; null until then, and on a plan's card, whose answer is its build. */
  answerHandedAt: Date | null;
  answeredByGithubId: number | null;
  /** The resume start an answer made after its asker stopped (#6887 step 2b), the account it went to, and the session that took it (get_start); null when none holds the card (card-answers.ts `RESUME_HELD`). */
  resumed: { start: number; account: string; session: string | null } | null;
  /** A resume for it waits in the start queue (no slot, or no account on the current prompt yet). */
  resumeWaiting: boolean;
  /**
   * On an open `ask` card in `open()`'s list: what an answer does now. `hands`: the asker is still calling and takes it on
   * its next check_in; `starts`: the asker stopped, so an answer starts an agent that carries on; `chat`: no console
   * start is tied to the asker (a person's own chat), so the answer waits for that chat's next check_in.
   */
  onAnswer?: OnAnswer;
}

export type OnAnswer = "hands" | "starts" | "chat";

/** Who is answering: a person, whether they are the owner, and the session when it is an agent's. */
export interface Answerer extends Actor {
  owner: boolean;
  /** `link`: the link the answering session checked in with, which tells the same Claude session apart across reconnects. */
  agent?: { connectionId: number; label: string; session: string | null; link?: string | null };
  /** The epic go this answer is given on (goes.ts, #7017): no person pressed it, and the card says so. */
  go?: number;
}

/** The option picked, counted from 0, or the words typed under "Something else". */
/** With an option, the depth its build runs at when the person switched it (#7010). */
/**
 * `heldStaysOpen`: a build picked on a held issue is refused and the card stays open, as any other refusal (#7035). Set by
 * the answers no person picked one by one (Start all, an epic's go), so the card still waits for a person once the hold ends.
 */
type CardPick = ({ option: number; depth?: Depth; heldStaysOpen?: boolean } | { text: string }) & { said?: string | null };

/** The most a relayed answer's `said` keeps: a link to the person's message, or their words (#7019). */
export const SAID_MOST = 1_000;

/**
 * What came of resuming an answered `ask` card (#6887 step 2b): a resume started, or waiting in the start queue; or
 * none, and why: the asker still calls (`live`) and takes the answer on its next check_in, it is a person's own chat
 * (`chat`), the answer was the recommended option an agent carried on with (`carried_on`), another session is live
 * on the issue (`other_live`), or there is nothing to resume (`nothing`: a plan's card, not answered, handed, resumed).
 */
export type Resumed =
  | { state: "started"; start: number; account: string; row: number }
  | { state: "queued"; row: number; place: number | null }
  | { state: "none"; why: "live" | "chat" | "carried_on" | "other_live" | "nothing" };

interface Answered {
  /** For an `ask` card: what its answer did about a session that had stopped (`Cards.resume`); null on a plan's card or a second press. */
  resumed?: Resumed | null;
  /** False when the card had already been answered or withdrawn: nothing was done. */
  done: boolean;
  card: Card;
  /** The build the answer started, when it started one, and the row of the start queue it was started from (the Work page's Running row's `row`). `already`: the yes found that build running and was handed it (#7182), so nothing new was started. */
  started: { id: number; account: string; row: number; already?: true } | null;
  /**
   * The build the answer put in the start queue, when no slot was free (#7018): it starts on its own when one frees.
   * `already` when that build was in line before this press (#7187): the yes had been given, and nothing new was queued.
   */
  queued: { row: number; place: number | null; already?: true } | null;
  /** Set when the pick was a build on a held issue (#7035): the card is answered and nothing started, for this reason. */
  notStarted?: string;
  /** The start queue's own answer for the build this answer put in line, for a tool that reports it as it reports any start. */
  placed?: Placed;
}

/** Where a build an answer starts goes, when the tool that passed the go on named it (#7019): an account, an issue it waits after. */
export interface BuildPlace {
  account?: { githubId: number; label: string } | null;
  after?: number | null;
}

export interface Cards {
  /**
   * The cards waiting for an answer, newest first; for `person`, only the ones they may answer. `answers`: also work out
   * what an answer to each `ask` card does now (`onAnswer`), for Work; it reads each asker's sessions, so only the
   * page that draws it asks.
   */
  open(limit?: number, person?: Pick<Answerer, "githubId" | "owner">, options?: { answers?: boolean }): Promise<Card[]>;
  /** The cards answered lately, newest answer first, and how many there are in all. */
  answered(limit?: number): Promise<{ total: number; cards: Card[] }>;
  get(id: number): Promise<Card | null>;
  /** The card a plan was posted with. */
  forPlan(plan: number): Promise<Card | null>;
  answer(id: number, pick: CardPick, by: Answerer, place?: BuildPlace): Promise<Answered>;
  /** Writes an `ask` card (#6887) for the session that asks; refused past `ASK_OPEN_MOST` open ones from that session. */
  ask(issue: number, card: PlanCard, by: Asker, carryOn: boolean): Promise<Card>;
  /**
   * Starts a resume for an answered `ask` card whose asker has stopped (#6887 step 2b), through the start queue, in the
   * asker's account when it can take it. `by` is who answered. A failure to start throws, and leaves the card answered.
   */
  resume(id: number, by?: Pick<Answerer, "githubId" | "login">): Promise<Resumed>;
  /** Resumes the answers nobody was handed that are past LIVE_MINUTES old (`quietAnswers`): every five minutes from main.ts. */
  sweep(): Promise<Resumed[]>;
}

/** Who asks an `ask` card: the person, their Claude account's name, the console session and the link it checked in with. */
export interface Asker {
  githubId: number;
  login: string;
  label: string;
  session: string;
  link: string | null;
}

/** How many `ask` cards one session may have open at once, so an agent in a loop cannot fill Work's Needs you. */
export const ASK_OPEN_MOST = 3;
/** An unanswered `ask` card older than this no longer counts against its session's limit; a session that checks in "done" withdraws its own. */
export const ASK_OPEN_HOURS = 24;

/** Whether `person` may answer a card: it is their own account's, or they are the owner. */
export const mayAnswer = (card: Pick<Card, "byGithubId">, person: Pick<Answerer, "githubId" | "owner">) => person.owner || person.githubId === card.byGithubId;

/**
 * The option a one-press yes picks (the Work page's Build, #7353): the recommended option when it builds, else the only one
 * that builds. Null when several build and none is recommended: that choice is made on the card itself.
 */
export function buildOption(card: Pick<Card, "options">): number | null {
  const building = card.options.flatMap((option, index) => (option.builds ? [{ option, index }] : []));
  const recommended = building.find((one) => one.option.recommended);
  if (recommended) return recommended.index;
  return building.length === 1 ? (building[0]?.index ?? null) : null;
}

/**
 * The option "Start all" picks (#7017): the recommended option, only when it builds and the card is a plan's. Unlike
 * `buildOption`, never the only builder of a card that recommends something else: a Hold-recommended card is left alone.
 */
export function recommendedBuild(card: { options: readonly CardOption[]; planId: number | null }): number | null {
  if (card.planId === null) return null;
  const index = recommendedOf(card);
  return index >= 0 && card.options[index]?.builds === true ? index : null;
}

/** True when the card's own answer was the yes that started its plan's build: an option that builds was picked on it. */
export const startedTheBuild = (card: Pick<Card, "answerOption" | "options" | "planId">) => card.planId !== null && card.answerOption !== null && card.options[card.answerOption]?.builds === true;

/**
 * Why an agent's build of a plan is refused while the plan's card is open (#7019): the person's go is passed on by answering
 * the card, so the option they picked and their words are kept on it. Names the card and its numbered options.
 */
export function aroundCardWords(card: Pick<Card, "id" | "planId" | "options">): string {
  const options = card.options.map((option, index) => `${index + 1} "${option.label}"`).join(", ");
  return (
    `Plan ${card.planId ?? ""} waits on card ${card.id}. Pass on the person's pick with answer_card: card ${card.id}, option N (${options}), ` +
    'and "said": their words or a link to their message; or send this call again with "option" and "said". An option that starts the build starts it.'
  );
}

/** Who passed an answer on from a chat, and what the person said there (#7019); nothing for a press on the Work page. */
export const relayOf = (card: Pick<Card, "said" | "relayedBy">) => ({
  ...(card.relayedBy ? { relayed_by: card.relayedBy.label } : {}),
  ...(card.said ? { said: card.said } : {}),
});

/** What was answered, in words: the option's label, the words typed, or that the yes came from elsewhere. */
export function answerOf(card: Card): { picked: string | null; text: string | null } {
  return { picked: pickedLabel(card.options, card.answerOption), text: card.answerText };
}

type Stamp = Date | string;
interface CardRecord {
  id: string | number;
  issue: number;
  title: string | null;
  by_github_id: string | number;
  by_login: string;
  by_label: string;
  by_session: string | null;
  plan_id: string | number | null;
  plan_body: string | null;
  plan_depth?: string | null;
  deep_ready?: boolean | null;
  question: string;
  options: CardOption[] | string;
  reason: string;
  state: Card["state"];
  answer_option: number | null;
  answer_text: string | null;
  answered_by_login: string | null;
  answered_at: Stamp | null;
  answer_said: string | null;
  relayed_by_connection_id: string | number | null;
  relayed_by_label: string | null;
  created_at: Stamp;
  outcome: string | null;
  changes: PlanChange[] | string | null;
  you_will_see: string[] | string | null;
  pull: number | null;
  size: PlanSize | string | null;
  claims: PlanClaim[] | string | null;
  claims_missing: boolean | null;
  pr_number: number | null;
  pr_state: string | null;
  pr_merged: boolean | null;
  pr_additions: number | null;
  pr_deletions: number | null;
  pr_files: number | null;
  returned_start: string | number | null;
  returned_account: string | null;
  carry_on: boolean | null;
  go_id: string | number | null;
  gives_go: boolean | null;
  asked_from: string | null;
  answer_handed_at: Stamp | null;
  answered_by_github_id: string | number | null;
  resume_start: string | number | null;
  resume_account: string | null;
  resume_session: string | null;
  resume_held: boolean | null;
  resume_waiting: boolean | null;
  finding: boolean | null;
}

const CARD_SELECT =
  "select c.id, c.issue, i.title, c.by_github_id, c.by_login, c.by_label, c.by_session, c.plan_id, p.body as plan_body, p.depth as plan_depth, " +
  // Whether a build may be switched to deep (#7010): some open account has a deep task.
  "(c.plan_id is not null and exists (select 1 from console.agent_start_addresses d join console.agent_connections k on k.github_id = d.github_id and k.label = d.label " +
  "where d.depth = 'deep' and k.revoked_at is null)) as deep_ready, c.question, c.options, c.reason, c.state, " +
  "c.answer_option, c.answer_text, c.answered_by_login, c.answered_at, c.answer_said, c.relayed_by_connection_id, c.relayed_by_label, c.created_at, c.outcome, c.changes, c.you_will_see, c.pull, c.size, c.claims, c.claims_missing, " +
  "pr.number as pr_number, pr.state as pr_state, pr.merged as pr_merged, pr.additions as pr_additions, pr.deletions as pr_deletions, pr.changed_files as pr_files, " +
  "c.returned_start, rs.account_label as returned_account, c.go_id, c.carry_on, c.asked_from, c.answer_handed_at, c.answered_by_github_id, c.resume_start, ms.account_label as resume_account, ms.bound_session as resume_session, " +
  `${RESUME_HELD} as resume_held, exists (select 1 from console.agent_queue q where q.resume_card = c.id and q.state in ('needs_yes', 'waiting', 'held', 'starting')) as resume_waiting, ` +
  // An incident's finding: the plan an investigation's own session posted (investigations.ts). It is answered on a row of its own on Work, not its issue's row.
  "exists (select 1 from console.agent_starts fs where fs.kind = 'investigate' and fs.issue = c.issue and c.by_session is not null and fs.bound_session = c.by_session) as finding, " +
  // A yes to its plan is a go for its steps' plans (goes.ts `givesGo`, #7017).
  "c.plan_id is not null and (coalesce(p.files_steps, false) or exists (select 1 from console.github_items si where si.parent_number = c.issue and not si.is_pull and si.state = 'open')) as gives_go " +
  "from console.agent_cards c left join console.github_items i on i.number = c.issue left join console.agent_plans p on p.id = c.plan_id " +
  "left join console.agent_starts rs on rs.id = c.returned_start left join console.agent_starts ms on ms.id = c.resume_start " +
  // The pull request: the one the plan named, else the newest open one whose body says it closes the issue.
  "left join lateral (select q.number, q.state, q.merged_at is not null as merged, g.additions, g.deletions, g.changed_files from console.github_items q " +
  "left join console.github_pulls g on g.number = q.number where q.is_pull and (q.number = c.pull or (c.pull is null and q.state = 'open' and q.closes @> jsonb_build_array(c.issue))) " +
  "order by q.number desc limit 1) pr on true ";


const toCard = (row: CardRecord): Card => ({
  id: Number(row.id),
  issue: row.issue,
  title: row.title,
  byGithubId: Number(row.by_github_id),
  byLogin: row.by_login,
  byLabel: row.by_label,
  bySession: row.by_session,
  planId: row.plan_id === null ? null : Number(row.plan_id),
  planBody: row.plan_body,
  planDepth: row.plan_depth === "deep" ? "deep" : "standard",
  deepReady: row.deep_ready === true,
  question: row.question,
  options: jsonOf(row.options) ?? [],
  reason: row.reason,
  state: row.state,
  answerOption: row.answer_option,
  answerText: row.answer_text,
  answeredBy: row.answered_by_login,
  answeredAt: row.answered_at ? new Date(row.answered_at) : null,
  said: row.answer_said ?? null,
  relayedBy:
    row.relayed_by_connection_id === null || row.relayed_by_connection_id === undefined
      ? null
      : { connectionId: Number(row.relayed_by_connection_id), label: row.relayed_by_label ?? "" },
  askedAt: new Date(row.created_at),
  facts: { outcome: row.outcome, changes: jsonOf(row.changes) ?? [], youWillSee: jsonOf(row.you_will_see) ?? [], pull: row.pull, size: jsonOf(row.size) },
  claims: jsonOf(row.claims) ?? [],
  claimsMissing: row.claims_missing === true,
  pull:
    row.pr_number === null
      ? null
      : { number: row.pr_number, state: row.pr_state ?? "open", merged: row.pr_merged === true, additions: row.pr_additions, deletions: row.pr_deletions, files: row.pr_files },
  returned: row.returned_start === null || row.returned_start === undefined ? null : { start: Number(row.returned_start), account: row.returned_account },
  carryOn: row.carry_on === true,
  givesGo: row.gives_go === true,
  go: row.go_id === null || row.go_id === undefined ? null : Number(row.go_id),
  finding: row.finding === true,
  askedFrom: row.asked_from ?? null,
  answerHandedAt: row.answer_handed_at ? new Date(row.answer_handed_at) : null,
  answeredByGithubId: row.answered_by_github_id === null || row.answered_by_github_id === undefined ? null : Number(row.answered_by_github_id),
  resumed: row.resume_start === null || row.resume_start === undefined || row.resume_held !== true ? null : { start: Number(row.resume_start), account: row.resume_account ?? "", session: row.resume_session ?? null },
  resumeWaiting: row.resume_waiting === true,
});

/** The index of a card's recommended option, counted from 0. */
export const recommendedOf = (card: { options: readonly CardOption[] }) => card.options.findIndex((option) => option.recommended);

export function createCards({ db, queue, now = () => new Date(), log = () => {} }: { db: Db; queue: Pick<Queue, "add">; now?: () => Date; log?: (line: string) => void }): Cards {
  const get = async (id: number): Promise<Card | null> => {
    const { rows } = await db.query<CardRecord>(`${CARD_SELECT}where c.id = $1`, [id]);
    return rows[0] ? toCard(rows[0]) : null;
  };
  const onAnswer = async (card: Card): Promise<OnAnswer> => {
    const target = await resumeTarget(db, card.id, now());
    return target === null ? "chat" : target.stopped && !target.otherLive ? "starts" : "hands";
  };

  async function resume(id: number, by?: Pick<Answerer, "githubId" | "login">): Promise<Resumed> {
    const card = await get(id);
    if (!card || card.planId !== null || card.state !== "answered" || card.answerHandedAt !== null || card.resumed !== null || card.resumeWaiting) return { state: "none", why: "nothing" };
    // The agent already went on with its recommended option: an answer that agrees with it has nothing to hand over.
    if (card.carryOn && card.answerOption !== null && card.answerOption === recommendedOf(card)) return { state: "none", why: "carried_on" };
    const target = await resumeTarget(db, id, now());
    if (!target) return { state: "none", why: "chat" };
    if (!target.stopped) return { state: "none", why: "live" };
    if (target.otherLive) return { state: "none", why: "other_live" };
    const who = by ?? (card.answeredByGithubId !== null && card.answeredBy ? { githubId: card.answeredByGithubId, login: card.answeredBy } : null);
    if (!who) return { state: "none", why: "nothing" };
    const placed = await queue.add({ kind: "resume", issue: card.issue, account: null, prefer: target.account, by: { githubId: who.githubId, login: who.login }, card: id, resumesStart: target.start });
    const resumed: Resumed =
      placed.state === "started" ? { state: "started", start: placed.started.id, account: placed.started.account, row: placed.row } : { state: "queued", row: placed.row, place: placed.place };
    await audit(db, "card_resumed", { githubId: who.githubId, login: who.login }, { card: id, issue: card.issue, resumes_start: target.start, ...(resumed.state === "started" ? { start: resumed.start } : { queue_row: resumed.row }) });
    return resumed;
  }

  // The owner answers any card; anyone else, their own accounts'.
  const theirs = (person?: Pick<Answerer, "githubId" | "owner">) => (person && !person.owner ? { where: " and c.by_github_id = $1", values: [person.githubId] } : { where: "", values: [] });

  return {
    async open(limit = 100, person, options = {}) {
      const { where, values } = theirs(person);
      const { rows } = await db.query<CardRecord>(`${CARD_SELECT}where c.state = 'open'${where} order by c.created_at desc, c.id desc limit $${values.length + 1}`, [...values, limit]);
      const cards = rows.map(toCard);
      // What an answer to an `ask` card would do now: hand it to its asker, or start an agent that carries on (#6887 step 2b).
      if (options.answers) for (const card of cards) if (card.planId === null) card.onAnswer = await onAnswer(card);
      return cards;
    },
    async answered(limit = 30) {
      const [{ rows }, total] = await Promise.all([
        db.query<CardRecord>(`${CARD_SELECT}where c.state = 'answered' order by c.answered_at desc, c.id desc limit $1`, [limit]),
        db.query<{ n: string | number }>("select count(*) as n from console.agent_cards where state = 'answered'"),
      ]);
      return { total: Number(total.rows[0]?.n ?? 0), cards: rows.map(toCard) };
    },
    get,
    async forPlan(plan) {
      const { rows } = await db.query<CardRecord>(`${CARD_SELECT}where c.plan_id = $1 order by c.id desc limit 1`, [plan]);
      return rows[0] ? toCard(rows[0]) : null;
    },
    async answer(id, pick, by, place = {}) {
      const card = await get(id);
      if (!card) throw new NotValid(`There is no card ${id}.`);
      if (!mayAnswer(card, by)) throw new NotAllowed(`Card ${id} is answered by ${card.byLogin}, whose account asked, or by the owner.`);
      // Not a lock, since an agent can open another session: it keeps the session that asked from answering itself by habit.
      if (askedIt(card, by.agent ? { ...by.agent, githubId: by.githubId } : null)) throw new NotAllowed("The session that asked does not answer its own card. A person, or the session they speak to, does.");

      let option: number | null = null;
      let text: string | null = null;
      if ("text" in pick) {
        text = withoutSecretShapes(withoutControls(pick.text).trim(), NOT_RECORDED).slice(0, ANSWER_MOST);
        if (!text) throw new NotValid("The answer is empty.");
      } else {
        if (!card.options[pick.option]) throw new NotValid(`Card ${id} has no such option.`);
        option = pick.option;
      }
      // What the person said, passed on by the session they speak to (#7019): cleaned as typed words are. Only an agent relays.
      const said = by.agent && pick.said ? withoutSecretShapes(withoutControls(pick.said).trim(), NOT_RECORDED).slice(0, SAID_MOST) || null : null;
      const relay = by.agent ? { connectionId: by.agent.connectionId, label: by.agent.label } : null;
      const picksBuild = option !== null && card.options[option]?.builds === true && card.planId !== null;
      // A build picked on a held issue (#7035): the pick is kept and the card answered, and nothing starts. The plan still
      // waits, so it is built from the issue's page once the hold is released. Any other refusal takes nothing, and so does
      // a hold when the answer was not one person's pick of this card (`heldStaysOpen`).
      let notStarted: string | null = null;
      if (picksBuild && card.state === "open") {
        const found = await readItem(db, card.issue);
        const refusal = found ? notStartable(found, "build") : `The console's copy of GitHub has no #${card.issue}.`;
        if (refusal && found && refusal === onHoldWords(found.number, found.hold) && !("heldStaysOpen" in pick && pick.heldStaysOpen)) notStarted = refusal;
        else if (refusal) throw new NotStarted(refusal);
      }
      const builds = picksBuild && notStarted === null;

      const at = now();
      // The card is taken in one step, so of two presses one answers it and the other finds it answered.
      const { rows } = await db.query(
        "update console.agent_cards set state = 'answered', answer_option = $2, answer_text = $3, answered_by_github_id = $4, answered_by_login = $5, answered_at = $6, " +
          "answer_said = $7, relayed_by_connection_id = $8, relayed_by_label = $9, go_id = $10 where id = $1 and state = 'open' returning id",
        [id, option, text, by.githubId, by.login, at, said, relay?.connectionId ?? null, relay?.label ?? null, by.go ?? null],
      );
      if (!rows.length) {
        // A second press on a card already answered: when its plan's build is in line, the press is told where (#7187).
        const inLine = builds && card.planId !== null ? await buildInLine(db, card.planId) : null;
        return { done: false, card: (await get(id)) ?? card, started: null, queued: inLine ? { ...inLine, already: true } : null };
      }

      let started: Answered["started"] = null;
      let queued: Answered["queued"] = null;
      let placedRow: Placed | undefined;
      if (builds) {
        try {
          // In the account that wrote the plan when it can be started now (not at its limit, and picking up starts: #7087), else the one
          // the console would choose, as the issue's page does for "any free account": one press should not fail on which account is free.
          const placed = await queue.add({
            kind: "build",
            issue: card.issue,
            plan: card.planId,
            ...("depth" in pick && pick.depth ? { depth: pick.depth } : {}),
            account: place.account ?? null,
            ...(place.account ? {} : { prefer: { githubId: card.byGithubId, label: card.byLabel } }),
            ...(place.after ? { after: place.after } : {}),
            by: { githubId: by.githubId, login: by.login },
            ...(by.agent ? { agent: by.agent } : {}),
          });
          placedRow = placed;
          // A yes with no free slot waits in the start queue (#7018): the card stays answered, and the build starts when a slot frees.
          if (placed.state === "started") started = { id: placed.started.id, account: placed.started.account, row: placed.row, ...(placed.already ? { already: true as const } : {}) };
          else queued = { row: placed.row, place: placed.place, ...(placed.already ? { already: true as const } : {}) };
        } catch (error) {
          // No build was started by this press, so its answer is taken back, and whoever pressed is told why. The card
          // is open again only while its plan still waits. A plan replaced meanwhile withdraws it, and one built
          // meanwhile (a yes from the issue's page in the same moment) leaves it answered, as that yes would have.
          await db.query(
            "update console.agent_cards c set state = case p.state when 'waiting' then 'open' when 'replaced' then 'withdrawn' else 'answered' end, answer_option = null, answer_text = null, " +
              "answer_said = null, relayed_by_connection_id = null, relayed_by_label = null, " +
              "answered_by_github_id = case when p.state = 'built' then c.answered_by_github_id end, answered_by_login = case when p.state = 'built' then c.answered_by_login end, " +
              "answered_at = case when p.state = 'built' then c.answered_at end, go_id = case when p.state = 'built' then c.go_id end " +
              "from console.agent_plans p where p.id = c.plan_id and c.id = $1 and c.state = 'answered' and c.answered_at = $2",
            [id, at],
          );
          throw error;
        }
        // A person's yes to a plan whose work is its steps is a go for their plans too (#7017), by the rule the card said
        // before the press (`givesGo`). A yes given on a go gives none of its own: one go reaches only as far as its giver
        // chose. Its build is placed, so a failure to record the go is logged, never the press's: its steps then get cards.
        if (card.planId !== null && card.givesGo && by.go === undefined) {
          const plan = card.planId;
          await recordGo(db, { issue: card.issue, card: id, plan, by: { githubId: by.githubId, login: by.login } }, at).catch((error: unknown) =>
            log(JSON.stringify({ event: "go_not_recorded", card: id, reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" })),
          );
        }
      }
      // An answer that starts no build (#7187) leaves none waiting for a yes: the plan's own row goes from the line. A later
      // yes from the issue's page or start_agent still builds it, with a row of its own (queue.ts `enter`).
      if (!picksBuild && card.planId !== null) {
        await db.query("update console.agent_queue set state = 'removed', reason = $2, changed_at = $3 where plan_id = $1 and kind = 'build' and state = 'needs_yes'", [card.planId, NO_BUILD_REASON, at]);
      }
      // An answer given on an epic's go (#7017) says so: no person pressed it, and the go names who gave the yes it stands on.
      await audit(db, "card_answered", by, { card: id, issue: card.issue, option, typed: text !== null, ...(relay ? { relayed_by: relay.connectionId, said: said !== null } : {}), start: started?.id ?? null, ...(queued ? { queue_row: queued.row } : {}), ...(by.go !== undefined ? { go: by.go } : {}), ...(notStarted ? { held: true } : {}) });
      // An `ask` card's answer to a session that has stopped starts one that picks its work up (#6887 step 2b). A failure
      // to start leaves the card answered, and the sweep tries again.
      let resumed: Resumed | null = null;
      if (card.planId === null) {
        try {
          resumed = await resume(id, by);
        } catch (error) {
          log(JSON.stringify({ event: "resume_not_started", card: id, reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" }));
        }
      }
      return { done: true, card: (await get(id)) ?? card, started, queued, resumed, ...(placedRow ? { placed: placedRow } : {}), ...(notStarted ? { notStarted } : {}) };
    },
    async ask(issue, card, by, carryOn) {
      const from = by.link ? sessionIdIn(by.link) : null;
      const at = now();
      // Written only while the session has fewer than the most open, asked in the last day: under a lock per asker, so two asks
      // at once cannot both pass the count. The same Claude session after a reconnect counts too, in the same person's account.
      const rows = await db.transaction(async (tx) => {
        await tx.query("select pg_advisory_xact_lock(hashtext('ask:' || $1::text))", [from ?? by.session]);
        const { rows: written } = await tx.query<{ id: string | number }>(
          "insert into console.agent_cards (issue, by_github_id, by_login, by_label, by_session, asked_from, plan_id, question, options, reason, carry_on, created_at) " +
            "select $1, $2, $3, $4, $5, $6, null, $7, $8::jsonb, $9, $10, $11 " +
            "where (select count(*) from console.agent_cards where plan_id is null and state = 'open' and created_at > $13 " +
            "and (by_session = $5 or ($6::text is not null and asked_from = $6::text and by_github_id = $2))) < $12 returning id",
          [issue, by.githubId, by.login, by.label, by.session, from, card.question, JSON.stringify(card.options), card.reason, carryOn, at, ASK_OPEN_MOST, new Date(at.getTime() - ASK_OPEN_HOURS * 3_600_000)],
        );
        return written;
      });
      const id = rows[0] ? Number(rows[0].id) : null;
      if (id === null) throw new NotAllowed(`This session already has ${ASK_OPEN_MOST} questions waiting for a person. Wait for an answer (it comes on your next check_in), or carry on without asking.`);
      await audit(db, "card_asked", { githubId: by.githubId, login: by.login }, { card: id, issue, carry_on: carryOn });
      const written = await get(id);
      if (!written) throw new Error(`Card ${id} was written and is not there.`);
      return written;
    },
    resume,
    async sweep() {
      const done: Resumed[] = [];
      for (const id of await quietAnswers(db, now())) {
        try {
          const resumed = await resume(id);
          // Nothing started: the next sweep takes the cards it has not looked at first.
          if (resumed.state === "none") await resumeChecked(db, id, now());
          done.push(resumed);
        } catch (error) {
          await resumeChecked(db, id, now()).catch(() => {});
          log(JSON.stringify({ event: "resume_not_started", card: id, reason: error instanceof Error ? error.message.slice(0, 200) : "unknown" }));
        }
      }
      return done;
    },
  };
}

/**
 * True when `agent` is the session that asked `card`: the same console session, or the same Claude session after a
 * reconnect, which is told by the `session_…` id in its checked-in link and only in the same person's account, since a
 * link is what a session says of itself.
 */
export function askedIt(card: Pick<Card, "bySession" | "askedFrom" | "byGithubId">, agent: { session: string | null; link?: string | null; githubId: number } | undefined | null): boolean {
  if (!agent) return false;
  if (agent.session && agent.session === card.bySession) return true;
  const from = agent.link ? sessionIdIn(agent.link) : null;
  return from !== null && from === card.askedFrom && agent.githubId === card.byGithubId;
}
