/**
 * Decision cards: a question an agent has for a person, with two to four
 * answers to pick from, one of them recommended, and always the person's own
 * words as another answer ("Something else"). Every open card is in one
 * list, "Needs you" (http/card-pages.ts) and `list_cards`, so a person
 * answers in one press instead of opening each issue's page.
 *
 * A plan is posted with a card (starts.ts writes the two in one step). An
 * option that `builds` is the yes to that plan's words: picking it starts
 * the build through `starts.start`, with the guards that has for every
 * build (one plan's words, a replaced plan refused, the session that asked
 * refused). Any other answer starts nothing, and the plan stays waiting on
 * its issue. The build reads what was picked, and any words typed, with its
 * plan (`get_plan`).
 *
 * Who answers: the person whose Claude account asked, or the owner. Never
 * the session that asked.
 */

import { audit, type Actor } from "./audit.js";
import type { Db } from "./db.js";
import { clean as withoutControls, NotAllowed, NotValid } from "./github-act.js";
import { NOT_RECORDED, withoutSecretShapes } from "./secret-shapes.js";
import { NotStarted, notStartable, type PlanCard, type Starts } from "./starts.js";
import { item as readItem } from "./work.js";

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
 * The card a plan on `issue` is posted with: what its author sent, checked,
 * or the default pair when it named no options. Refused: fewer than two or
 * more than four options, anything but exactly one recommended, a label
 * over 40 characters, an option that says nothing of what it does, a
 * recommendation without its reason, and options none of which builds (a
 * plan's card that could start nothing would fold away on a press and leave
 * its plan waiting unseen). What is kept has anything shaped like
 * a secret blanked, as the call log does.
 */
export function planCard(issue: number, ask: CardAsk = {}): PlanCard {
  const question = clean(ask.question ?? "") || `Build the plan for #${issue}?`;
  if (question.length > QUESTION_MOST) throw new NotValid(`The question is too long: the most is ${QUESTION_MOST} characters. About twelve words reads best.`);
  if (!ask.options?.length) {
    if (ask.reason?.trim()) throw new NotValid('"recommended_because" is the reason for one of your own options. Name the options, or leave it out.');
    return { question, ...PLAN_DEFAULT };
  }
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
  if (!options.some((option) => option.builds)) throw new NotValid('No option starts the build. Set "builds" to true on each option that is a yes to this plan; the others start nothing.');
  const reason = clean(ask.reason ?? "");
  if (!reason) throw new NotValid('Say in one line why that option is the one you recommend ("recommended_because").');
  if (reason.length > REASON_MOST) throw new NotValid(`The reason is too long: one line, ${REASON_MOST} characters at most.`);
  return { question, options, reason };
}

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
  question: string;
  options: CardOption[];
  reason: string;
  state: "open" | "answered" | "withdrawn";
  /** The option picked, counted from 0; null when words were typed, or the yes was given elsewhere. */
  answerOption: number | null;
  answerText: string | null;
  answeredBy: string | null;
  answeredAt: Date | null;
  askedAt: Date;
}

/** Who is answering: a person, whether they are the owner, and the session when it is an agent's. */
export interface Answerer extends Actor {
  owner: boolean;
  agent?: { connectionId: number; label: string; session: string | null };
}

/** The option picked, counted from 0, or the words typed under "Something else". */
type CardPick = { option: number } | { text: string };

interface Answered {
  /** False when the card had already been answered or withdrawn: nothing was done. */
  done: boolean;
  card: Card;
  /** The build the answer started, when it started one. */
  started: { id: number; account: string } | null;
}

export interface Cards {
  /** The cards waiting for an answer, newest first; for `person`, only the ones they may answer. */
  open(limit?: number, person?: Pick<Answerer, "githubId" | "owner">): Promise<Card[]>;
  /** The cards answered lately, newest answer first, and how many there are in all. */
  answered(limit?: number): Promise<{ total: number; cards: Card[] }>;
  get(id: number): Promise<Card | null>;
  /** The card a plan was posted with. */
  forPlan(plan: number): Promise<Card | null>;
  answer(id: number, pick: CardPick, by: Answerer): Promise<Answered>;
}

/** Whether `person` may answer a card: it is their own account's, or they are the owner. */
export const mayAnswer = (card: Pick<Card, "byGithubId">, person: Pick<Answerer, "githubId" | "owner">) => person.owner || person.githubId === card.byGithubId;

/** True when the card's own answer was the yes that started its plan's build: an option that builds was picked on it. */
export const startedTheBuild = (card: Pick<Card, "answerOption" | "options" | "planId">) => card.planId !== null && card.answerOption !== null && card.options[card.answerOption]?.builds === true;

/** What was answered, in words: the option's label, the words typed, or that the yes came from elsewhere. */
export function answerOf(card: Card): { picked: string | null; text: string | null } {
  return { picked: card.answerOption === null ? null : (card.options[card.answerOption]?.label ?? null), text: card.answerText };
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
  question: string;
  options: CardOption[] | string;
  reason: string;
  state: Card["state"];
  answer_option: number | null;
  answer_text: string | null;
  answered_by_login: string | null;
  answered_at: Stamp | null;
  created_at: Stamp;
}

const CARD_SELECT =
  "select c.id, c.issue, i.title, c.by_github_id, c.by_login, c.by_label, c.by_session, c.plan_id, p.body as plan_body, c.question, c.options, c.reason, c.state, " +
  "c.answer_option, c.answer_text, c.answered_by_login, c.answered_at, c.created_at " +
  "from console.agent_cards c left join console.github_items i on i.number = c.issue left join console.agent_plans p on p.id = c.plan_id ";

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
  question: row.question,
  // One driver hands jsonb back read, another as its text.
  options: typeof row.options === "string" ? (JSON.parse(row.options) as CardOption[]) : row.options,
  reason: row.reason,
  state: row.state,
  answerOption: row.answer_option,
  answerText: row.answer_text,
  answeredBy: row.answered_by_login,
  answeredAt: row.answered_at ? new Date(row.answered_at) : null,
  askedAt: new Date(row.created_at),
});

export function createCards({ db, starts, now = () => new Date() }: { db: Db; starts: Pick<Starts, "start">; now?: () => Date }): Cards {
  const get = async (id: number): Promise<Card | null> => {
    const { rows } = await db.query<CardRecord>(`${CARD_SELECT}where c.id = $1`, [id]);
    return rows[0] ? toCard(rows[0]) : null;
  };
  // The owner answers any card; anyone else, their own accounts'.
  const theirs = (person?: Pick<Answerer, "githubId" | "owner">) => (person && !person.owner ? { where: " and c.by_github_id = $1", values: [person.githubId] } : { where: "", values: [] });

  return {
    async open(limit = 100, person) {
      const { where, values } = theirs(person);
      const { rows } = await db.query<CardRecord>(`${CARD_SELECT}where c.state = 'open'${where} order by c.created_at desc, c.id desc limit $${values.length + 1}`, [...values, limit]);
      return rows.map(toCard);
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
    async answer(id, pick, by) {
      const card = await get(id);
      if (!card) throw new NotValid(`There is no card ${id}.`);
      if (!mayAnswer(card, by)) throw new NotAllowed(`Card ${id} is answered by ${card.byLogin}, whose account asked, or by the owner.`);
      // Not a lock, since an agent can open another session: it keeps the session that asked from answering itself by habit.
      if (by.agent?.session && by.agent.session === card.bySession) throw new NotAllowed("The session that asked does not answer its own card. A person, or the session they speak to, does.");

      let option: number | null = null;
      let text: string | null = null;
      if ("text" in pick) {
        text = withoutSecretShapes(withoutControls(pick.text).trim(), NOT_RECORDED).slice(0, ANSWER_MOST);
        if (!text) throw new NotValid("The answer is empty.");
      } else {
        if (!card.options[pick.option]) throw new NotValid(`Card ${id} has no such option.`);
        option = pick.option;
      }
      const builds = option !== null && card.options[option]?.builds === true && card.planId !== null;
      if (builds && card.state === "open") {
        const found = await readItem(db, card.issue);
        const refusal = found ? notStartable(found) : `The console's copy of GitHub has no #${card.issue}.`;
        if (refusal) throw new NotStarted(refusal);
      }

      const at = now();
      // The card is taken in one step, so of two presses one answers it and the other finds it answered.
      const { rows } = await db.query(
        "update console.agent_cards set state = 'answered', answer_option = $2, answer_text = $3, answered_by_github_id = $4, answered_by_login = $5, answered_at = $6 where id = $1 and state = 'open' returning id",
        [id, option, text, by.githubId, by.login, at],
      );
      if (!rows.length) return { done: false, card: (await get(id)) ?? card, started: null };

      let started: Answered["started"] = null;
      if (builds) {
        try {
          // In the account that wrote the plan when it can be started now, else the one the console would choose, as the
          // issue's page does for "any free account": one press should not fail on which account is free.
          const made = await starts.start({
            kind: "build",
            issue: card.issue,
            plan: card.planId,
            account: null,
            prefer: { githubId: card.byGithubId, label: card.byLabel },
            by: { githubId: by.githubId, login: by.login },
            ...(by.agent ? { agent: by.agent } : {}),
          });
          started = { id: made.id, account: made.account };
        } catch (error) {
          // No build was started by this press, so its answer is taken back, and whoever pressed is told why. The card
          // is open again only while its plan still waits. A plan replaced meanwhile withdraws it, and one built
          // meanwhile (a yes from the issue's page in the same moment) leaves it answered, as that yes would have.
          await db.query(
            "update console.agent_cards c set state = case p.state when 'waiting' then 'open' when 'replaced' then 'withdrawn' else 'answered' end, answer_option = null, answer_text = null, " +
              "answered_by_github_id = case when p.state = 'built' then c.answered_by_github_id end, answered_by_login = case when p.state = 'built' then c.answered_by_login end, " +
              "answered_at = case when p.state = 'built' then c.answered_at end " +
              "from console.agent_plans p where p.id = c.plan_id and c.id = $1 and c.state = 'answered' and c.answered_at = $2",
            [id, at],
          );
          throw error;
        }
      }
      await audit(db, "card_answered", by, { card: id, issue: card.issue, option, typed: text !== null, start: started?.id ?? null });
      return { done: true, card: (await get(id)) ?? card, started };
    },
  };
}
