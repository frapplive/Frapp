/**
 * The tools for decision cards (src/cards.ts): the questions waiting for a
 * person, and answering one. They are Work's cards as tools, so the
 * session a person speaks to can show the cards and answer them with that
 * person's words.
 */

import { markHanded } from "./card-answers.js";
import { answerOf, ANSWER_MOST, relayOf, SAID_MOST, ASK_OPEN_MOST, askCard, askedIt, LABEL_MOST, mayAnswer, OPTIONS_MOST, recommendedOf, type Card, type Cards, type Resumed } from "./cards.js";
import { NotAllowed, NotValid } from "./github-act.js";
import { personFor } from "./home.js";
import { DEPTHS, NotStarted } from "./starts.js";
import { tool, type Tool, type ToolContext } from "./tool-kit.js";
import { item as readItem } from "./work.js";

/** Where a build in line stands, in a sentence: its number, or that it waits after an issue still open first (#7353). */
const inLine = (place: number | null) => (place === null ? "waiting after an issue that is still open" : `number ${place} in line`);

const cards = (context: ToolContext): Cards => {
  if (!context.cards) throw new NotStarted("Decision cards are not set up on this console.");
  return context.cards;
};

const cardOf = (card: Card, context: ToolContext) => ({
  card: card.id,
  issue: card.issue,
  title: card.title,
  asked_by: card.byLabel,
  person: card.byLogin,
  plan: card.planId,
  question: card.question,
  // Options are numbered from 1, as answer_card takes them.
  options: card.options.map((option, index) => ({ option: index + 1, label: option.label, effect: option.effect, recommended: option.recommended, starts_the_build: option.builds })),
  recommended_because: card.reason,
  state: card.state,
  asked: card.askedAt.toISOString(),
  you_can_answer:
    card.state === "open" && mayAnswer(card, personFor({ allowlist: context.people }, context.caller)) && !askedIt(card, context.session ? { session: context.session.id, link: context.session.sessionLink, githubId: context.caller.githubId } : null),
  ...(card.planId === null && card.carryOn ? { carries_on: true } : {}),
  // A card opened again because its build never checked in (#7087): which start that was, so the next yes is not taken for a second build.
  ...(card.returned && card.state === "open" ? { given_back: { start: card.returned.start, account: card.returned.account } } : {}),
  ...(card.state === "answered" ? { answer: { ...answerOf(card), by: card.answeredBy, at: card.answeredAt?.toISOString() ?? null, ...relayOf(card) } } : {}),
});

/** What answering an `ask` card did, in a sentence: kept for the asker, or a resume started or queued because it had stopped (#6887 step 2b). */
export function resumedWords(resumed: Resumed | null): string {
  if (resumed?.state === "started") return `The answer is kept on the card. The session that asked had stopped, so a resume started in ${resumed.account} picks its work up with this answer.`;
  if (resumed?.state === "queued") return `The answer is kept on the card. The session that asked had stopped, so a resume waits in the start queue, ${inLine(resumed.place)}, and picks its work up with this answer.`;
  return "The answer is kept on the card.";
}

/** What the session that asked is told to do meanwhile: stop, or carry on with its recommended option. */
export const meanwhile = (card: Pick<Card, "carryOn" | "options">) => {
  const recommended = recommendedOf(card);
  return card.carryOn
    ? `Carry on with option ${recommended + 1} ("${card.options[recommended]?.label ?? ""}") meanwhile, and say so in your pull request. The answer comes on your next check_in; if a person picks otherwise, undo it.`
    : 'Stop, and check_in "blocked" with a note naming this card. The answer comes on your next check_in, or read it with get_card.';
};

export const CARD_TOOLS: Tool[] = [
  tool({
    name: "ask",
    title: "Ask a person a question with a few answers",
    description:
      `Ask the person you work for a question that is not a plan (a plan's question goes with post_plan): one question in about twelve words, 2 to 4 options each with a label of ${LABEL_MOST} characters at most and one sentence on what you will do if it is picked, exactly one recommended, with "recommended_because". A person can always type their own answer instead. It shows on the console's Work page, in Needs you, with the other cards. Then either stop and check in "blocked", or, when the step can be undone, set "carry_on" and carry on with your recommended option meanwhile. The answer comes to this session on its next check_in (or read it with get_card). If this session was started by the console and has stopped by the time a person answers, the answer starts a new session that picks your work up from your branch or pull request instead. At most ${ASK_OPEN_MOST} of your questions wait at once.`,
    writes: true,
    about: "issue",
    keyed: true,
    input: {
      issue: { type: "integer", description: "The issue or pull request the question is about.", min: 1 },
      question: { type: "string", description: "The question, in about twelve plain words.", max: 1000 },
      options: {
        type: "list",
        description: "The answers a person picks from: 2 to 4, exactly one recommended.",
        most: 8,
        of: {
          label: { type: "string", description: `The words on the button, ${LABEL_MOST} characters at most.`, max: 200 },
          effect: { type: "string", description: "One sentence on what you will do if this is picked.", max: 1000 },
          recommended: { type: "boolean", description: "True for the one option you recommend.", optional: true },
        },
      },
      recommended_because: { type: "string", description: "One line on why the recommended option is the one you recommend.", max: 1000 },
      carry_on: { type: "boolean", description: "True when you carry on with the recommended option until a person picks: only for a step that can be undone. Left out, you stop and wait.", optional: true },
    },
    async run(context, args) {
      const desk = cards(context);
      // The answer is handed back to the session that asked, so a call with none has nowhere for it to go.
      if (!context.session) throw new NotAllowed("A question is asked from a session, so the console can hand its answer back to it. Connect again and call from there.");
      const card = askCard({ question: args.question, options: args.options, reason: args.recommended_because });
      const found = await readItem(context.db, args.issue);
      if (!found) throw new NotValid(`The console's copy of GitHub has no #${args.issue}.`);
      const asked = await desk.ask(
        found.number,
        card,
        { githubId: context.caller.githubId, login: context.caller.login, label: context.caller.label, session: context.session.id, link: context.session.sessionLink },
        args.carry_on === true,
      );
      return { card: asked.id, number: asked.issue, state: asked.state, carry_on: asked.carryOn, next: meanwhile(asked) };
    },
  }),
  tool({
    name: "get_card",
    title: "One decision card, with its answer",
    description:
      "One decision card by its number: its question, its options, and its answer once a person gave one (the option picked, or their own words, by whom and when). Read the answer to a question you asked with ask here, or wait for it on your next check_in: read here, it is not handed to you again there.",
    // It reads, but the session that asked reading its answer marks it handed, as read_inbox marks messages.
    writes: true,
    input: { card: { type: "integer", description: "The card's number, from ask or list_cards.", min: 1 } },
    async run(context, args) {
      const card = await cards(context).get(args.card);
      if (!card) throw new NotValid(`There is no card ${args.card}.`);
      // The session a resume start bound (#6887 step 2b) reads the answer as the asker would.
      const asker = context.session
        ? askedIt(card, { session: context.session.id, link: context.session.sessionLink, githubId: context.caller.githubId }) || (card.resumed?.session != null && card.resumed.session === context.session.id)
        : false;
      // The session that asked has now read its answer: it is not handed it again on check_in.
      if (asker && card.planId === null && card.state === "answered" && card.answerHandedAt === null) await markHanded(context.db, card.id, context.now);
      return {
        ...cardOf(card, context),
        ...(asker && card.planId === null ? { you_asked: true, next: card.state === "answered" ? "A person answered: go on with what they picked or wrote." : card.state === "open" ? meanwhile(card) : "It was withdrawn." } : {}),
      };
    },
  }),
  tool({
    name: "list_cards",
    title: "The questions waiting for a person",
    description:
      'The decision cards waiting for an answer, from every account, newest first, as the Work page in the console lists them: who asks, on which issue, the question, its options with the recommended one marked, and whether the person you act for can answer it. A card about a plan names it: get_plan reads its words. Show a person the question and its options as they are, and take their pick to answer_card. "answered" true lists the ones answered lately instead.',
    writes: false,
    input: { answered: { type: "boolean", description: "True for the cards answered lately, with their answers.", optional: true } },
    async run(context, args) {
      const desk = cards(context);
      if (args.answered) {
        const { total, cards: rows } = await desk.answered();
        return { answered: total, cards: rows.map((card) => cardOf(card, context)) };
      }
      const rows = await desk.open();
      return { waiting: rows.length, cards: rows.map((card) => cardOf(card, context)) };
    },
  }),
  tool({
    name: "answer_card",
    title: "Answer a card for the person you act for",
    description:
      'Answer one decision card with what a person said: "option" is the number of the option they picked, as list_cards gives it, or "text" is their own answer in their own words when none of the options fits. Give one, not both. Picking an option that starts the build is that person\'s yes to the plan the card names, and starts its build: this is how a go a person gives in chat reaches a plan, never start_agent around the card. Give "said" too: a link to the person\'s message, or their words, kept on the card with this connection\'s name so the build and the Work page see whose go it was. Only for a card of the person you act for, or any card when that person is the owner; never from the session that asked, and never without the person having answered.',
    writes: true,
    input: {
      card: { type: "integer", description: "The card's number, from list_cards.", min: 1 },
      option: { type: "integer", description: "The number of the option picked, from 1.", min: 1, max: OPTIONS_MOST, optional: true },
      text: { type: "string", description: "The person's own answer, when none of the options fits.", max: ANSWER_MOST, optional: true },
      depth: {
        type: "string",
        description: "With an option that starts the build: the depth the person picked for it, when they switched it from the one the plan recommends (#7010). deep runs on the account's stronger task. Left out, the plan's own.",
        enum: DEPTHS,
        optional: true,
      },
      said: { type: "string", description: "What the person said: a link to their message, or their words, as they said them.", max: SAID_MOST, optional: true },
    },
    async run(context, args) {
      const desk = cards(context);
      if ((args.option === undefined) === (args.text === undefined)) throw new NotValid('Give "option" or "text": one of them, not both.');
      // The session is how the one that asked is told apart, so a call that names none is not let answer.
      if (!context.session) throw new NotAllowed("A card is answered from a session, so the console can tell it is not the one that asked. Connect again and call from there.");
      const person = personFor({ allowlist: context.people }, context.caller);
      const answered = await desk.answer(args.card, { ...(args.option !== undefined ? { option: args.option - 1, ...(args.depth ? { depth: args.depth } : {}) } : { text: args.text ?? "" }), said: args.said ?? null }, {
        githubId: person.githubId,
        login: person.login,
        owner: person.owner,
        agent: { connectionId: context.caller.connectionId, label: context.caller.label, session: context.session?.id ?? null, link: context.session?.sessionLink ?? null },
      });
      const { card } = answered;
      const about = { card: card.id, number: card.issue, state: card.state, ...(card.state === "answered" ? { answer: { ...answerOf(card), by: card.answeredBy, ...relayOf(card) } } : {}) };
      if (!answered.done) {
        return {
          ...about,
          changed: false,
          ...(answered.queued ? { waiting: true, already: true, queue_row: answered.queued.row, place: answered.queued.place } : {}),
          next:
            card.state !== "answered"
              ? "It was withdrawn: a newer plan replaced the one it asked about. Nothing was changed."
              : answered.queued
                ? `It had already been answered, and its build is already in the start queue, ${inLine(answered.queued.place)}. Nothing was changed.`
                : "It had already been answered. Nothing was changed.",
        };
      }
      return {
        ...about,
        changed: true,
        ...(answered.started ? { start: answered.started.id, account: answered.started.account } : {}),
        ...(answered.queued ? { waiting: true, ...(answered.queued.already ? { already: true } : {}), queue_row: answered.queued.row, place: answered.queued.place } : {}),
        ...(answered.resumed && answered.resumed.state !== "none" ? { resumed: answered.resumed.state === "started" ? { start: answered.resumed.start, account: answered.resumed.account } : { queue_row: answered.resumed.row, place: answered.resumed.place } } : {}),
        ...(answered.notStarted ? { not_started: answered.notStarted } : {}),
        next: answered.notStarted
          ? `The answer is kept, and nothing was started: ${answered.notStarted} The plan still waits, and is built from the issue's page or with start_agent once the hold is released.`
          : answered.started
          ? "The build was started. The agent reads the plan and this answer with get_plan."
          : answered.queued?.already
            ? `The build of this plan was already in the start queue, ${inLine(answered.queued.place)}, so nothing new was queued. The card is answered.`
            : answered.queued
              ? answered.queued.place === null
                ? "The build waits in the start queue after an issue that is still open, and starts on its own once that is done and a slot frees."
                : `No slot was free, so the build waits in the start queue, number ${answered.queued.place} in line, and starts on its own when one frees.`
            : card.planId === null ? resumedWords(answered.resumed ?? null) : "Nothing was started, and the plan no longer waits for a yes: it reads \"Closed, no build\". It can still be built later from its issue's page or with start_agent, and this answer stays on its card.",
      };
    },
  }),
];
