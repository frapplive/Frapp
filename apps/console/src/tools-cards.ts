/**
 * The tools for decision cards (src/cards.ts): the questions waiting for a
 * person, and answering one. They are the Inbox page as tools, so the
 * session a person speaks to can show the cards and answer them with that
 * person's words.
 */

import { answerOf, ANSWER_MOST, mayAnswer, OPTIONS_MOST, type Card, type Cards } from "./cards.js";
import { NotAllowed, NotValid } from "./github-act.js";
import { personFor } from "./home.js";
import { NotStarted } from "./starts.js";
import { tool, type Tool, type ToolContext } from "./tool-kit.js";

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
  you_can_answer: card.state === "open" && mayAnswer(card, personFor({ allowlist: context.people }, context.caller)) && !(context.session?.id && context.session.id === card.bySession),
  // A card opened again because its build never checked in (#7087): which start that was, so the next yes is not taken for a second build.
  ...(card.returned && card.state === "open" ? { given_back: { start: card.returned.start, account: card.returned.account } } : {}),
  ...(card.state === "answered" ? { answer: { ...answerOf(card), by: card.answeredBy, at: card.answeredAt?.toISOString() ?? null } } : {}),
});

export const CARD_TOOLS: Tool[] = [
  tool({
    name: "list_cards",
    title: "The questions waiting for a person",
    description:
      'The decision cards waiting for an answer, from every account, newest first, as the Inbox page in the console lists them: who asks, on which issue, the question, its options with the recommended one marked, and whether the person you act for can answer it. A card about a plan names it: get_plan reads its words. Show a person the question and its options as they are, and take their pick to answer_card. "answered" true lists the ones answered lately instead.',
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
      'Answer one decision card with what a person said: "option" is the number of the option they picked, as list_cards gives it, or "text" is their own answer in their own words when none of the options fits. Give one, not both. Picking an option that starts the build is that person\'s yes to the plan the card names, and starts its build. Only for a card of the person you act for, or any card when that person is the owner; never from the session that asked, and never without the person having answered.',
    writes: true,
    input: {
      card: { type: "integer", description: "The card's number, from list_cards.", min: 1 },
      option: { type: "integer", description: "The number of the option picked, from 1.", min: 1, max: OPTIONS_MOST, optional: true },
      text: { type: "string", description: "The person's own answer, when none of the options fits.", max: ANSWER_MOST, optional: true },
    },
    async run(context, args) {
      const desk = cards(context);
      if ((args.option === undefined) === (args.text === undefined)) throw new NotValid('Give "option" or "text": one of them, not both.');
      // The session is how the one that asked is told apart, so a call that names none is not let answer.
      if (!context.session) throw new NotAllowed("A card is answered from a session, so the console can tell it is not the one that asked. Connect again and call from there.");
      const person = personFor({ allowlist: context.people }, context.caller);
      const answered = await desk.answer(args.card, args.option !== undefined ? { option: args.option - 1 } : { text: args.text ?? "" }, {
        githubId: person.githubId,
        login: person.login,
        owner: person.owner,
        agent: { connectionId: context.caller.connectionId, label: context.caller.label, session: context.session?.id ?? null },
      });
      const { card } = answered;
      const about = { card: card.id, number: card.issue, state: card.state, ...(card.state === "answered" ? { answer: { ...answerOf(card), by: card.answeredBy } } : {}) };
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
        next: answered.started
          ? "The build was started. The agent reads the plan and this answer with get_plan."
          : answered.queued?.already
            ? `The build of this plan was already in the start queue, ${inLine(answered.queued.place)}, so nothing new was queued. The card is answered.`
            : answered.queued
              ? answered.queued.place === null
                ? "The build waits in the start queue after an issue that is still open, and starts on its own once that is done and a slot frees."
                : `No slot was free, so the build waits in the start queue, number ${answered.queued.place} in line, and starts on its own when one frees.`
            : card.planId === null ? "The answer is kept on the card." : "Nothing was started, and the plan no longer waits for a yes: it reads \"Closed, no build\". It can still be built later from its issue's page or with start_agent, and this answer stays on its card.",
      };
    },
  }),
];
