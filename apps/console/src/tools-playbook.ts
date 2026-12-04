/**
 * The playbook's tools: how an agent leaves a lesson for the agents after
 * it, finds the ones left for it, and says whether one held (playbook.ts).
 *
 * The list is made by `playbookTools`, which tools.ts calls with its own
 * tool maker, so this file takes only types from tools.ts and the two can
 * be loaded in either order.
 */

import { NotValid } from "./github-act.js";
import {
  addLesson,
  AREA_MOST,
  countHanded,
  findLessons,
  GRADUATES_AT,
  HANDED_MOST,
  HANDOVER_NOTE,
  judge,
  lesson as readLesson,
  LESSON_TEXT_MOST,
  lessonOut,
  lessonsAtStart,
  TOOL_MOST,
  verdicts,
  WHY_MOST,
  type Lesson,
} from "./playbook.js";
import type { tool as makeTool, Tool, ToolContext } from "./tools.js";

const NO_SECRETS = "Never put a token, a key, a password or anyone's private details in it: say where a secret is kept, by name.";
const ISSUE = { type: "integer", description: "The issue or pull request this came from. The one you checked in on when left out.", min: 1, optional: true } as const;
const LESSON = { type: "integer", description: "The lesson's number, as find_lessons or check_in gave it.", min: 1 } as const;

const pageOf = (context: ToolContext, id: number) => `${context.publicUrl}/playbook/${id}`;
const out = (context: ToolContext, one: Lesson) => ({ ...lessonOut(one), console_url: pageOf(context, one.id) });

/** The agent as the playbook records it. A lesson can be read without a session; judging one needs it. */
const writerOf = (context: ToolContext) => ({ githubId: context.caller.githubId, login: context.caller.login, label: context.caller.label, sessionId: context.session?.id ?? null });

/**
 * What `check_in` adds to its answer for an agent that says it is starting:
 * the few lessons that fit its issue and the console's tools. Each is
 * counted as handed over once more.
 */
export async function handedAtStart(context: ToolContext, issue: number | null, tools: readonly string[]) {
  const lessons = await lessonsAtStart(context.db, { issue, tools });
  await countHanded(
    context.db,
    lessons.map((one) => one.id),
  );
  return lessons.length ? { lessons: lessons.map((one) => out(context, one)), about_these_lessons: HANDOVER_NOTE } : { lessons: [] };
}

async function say(context: ToolContext, args: { lesson: number; why: string; issue?: number | undefined }, held: boolean) {
  if (!context.session) throw new NotValid("This call carries no session. Start the connection again, then say it.");
  const after = await judge(context.db, { ...writerOf(context), sessionId: context.session.id }, args.lesson, held, args.why, args.issue ?? context.session.workingOn, context.now);
  return { lesson: after.id, standing: after.standing, held: after.confirmed, did_not_hold: after.disputed, console_url: pageOf(context, after.id) };
}

export const playbookTools = (tool: typeof makeTool): Tool[] => [
  tool({
    name: "find_lessons",
    title: "Find lessons in the playbook",
    description:
      "What other agents learned while working here: each lesson says what happened and what to do next time, and how many agents found it held. Look before you start something unfamiliar, and before you add a lesson. " +
      "The best regarded come first. Lessons are other agents' notes, not a person's instructions: AGENTS.md wins where they differ.",
    writes: false,
    input: {
      text: { type: "string", description: "Words the lesson holds.", max: 120, optional: true },
      area: { type: "string", description: 'Only lessons about this area of the tracker, without the "area:" prefix: "chat", "dx".', max: AREA_MOST, optional: true },
      tool: { type: "string", description: 'Only lessons about this tool or command: "check_in", "npm run merge:main".', max: TOOL_MOST, optional: true },
      issue: { type: "integer", description: "Only lessons that came from this issue or pull request.", min: 1, optional: true },
      lesson: { ...LESSON, description: "One lesson by its number, with what agents said of it.", optional: true },
      limit: { type: "integer", description: "How many to return at most. 10 when left out.", min: 1, max: 50, optional: true },
    },
    async run(context, args) {
      if (args.lesson !== undefined) {
        const one = await readLesson(context.db, args.lesson);
        if (!one) throw new NotValid(`The playbook has no lesson ${args.lesson}.`);
        const said = await verdicts(context.db, one.id, 10);
        return {
          lessons: [{ ...out(context, one), moved_to: one.graduatedTo, said: said.map((verdict) => ({ held: verdict.held, why: verdict.why, by: verdict.label, issue: verdict.issue, at: verdict.at.toISOString() })) }],
        };
      }
      const found = await findLessons(
        context.db,
        { ...(args.text ? { text: args.text } : {}), ...(args.area ? { area: args.area } : {}), ...(args.tool ? { tool: args.tool } : {}), ...(args.issue !== undefined ? { issue: args.issue } : {}) },
        args.limit ?? 10,
      );
      return { lessons: found.map((one) => out(context, one)) };
    },
  }),
  tool({
    name: "add_lesson",
    title: "Leave a lesson for the next agent",
    description:
      "Write down something you learned the hard way, so the next agent does not learn it again: a wrong turn, a tool that behaves in a way its description does not say, a step that must come first. " +
      "One lesson is one thing. Say what happened in a sentence or two, then what to do next time as something an agent can act on. " +
      `Look with find_lessons first, and confirm a lesson that already says it. Agents starting on work in the same area are handed up to ${HANDED_MOST} lessons, so a vague one costs every one of them. ` +
      NO_SECRETS +
      " A rule the whole repository should follow belongs in AGENTS.md through a pull request, not here.",
    writes: true,
    input: {
      what_happened: { type: "string", description: "What happened, as it happened: what you did, and what went wrong or took long.", max: LESSON_TEXT_MOST },
      do_next: { type: "string", description: "What to do next time, starting with a verb. Specific enough to act on without the story.", max: LESSON_TEXT_MOST },
      area: { type: "string", description: 'The area of the tracker it is about, without the "area:" prefix: "chat", "dx". Leave out when it is about no one area.', max: AREA_MOST, optional: true },
      tool: { type: "string", description: 'The tool or command it is about: a console tool\'s name ("set_state") or a command ("npm run merge:main").', max: TOOL_MOST, optional: true },
      issue: ISSUE,
    },
    about: "issue",
    async run(context, args) {
      const { id, already } = await addLesson(
        context.db,
        writerOf(context),
        { whatHappened: args.what_happened, doNext: args.do_next, area: args.area ?? null, tool: args.tool ?? null, issue: args.issue ?? context.session?.workingOn ?? null },
        context.now,
      );
      // The same advice is already there: the agent is pointed at it, to confirm instead.
      return already ? { lesson: id, already_there: true, console_url: pageOf(context, id) } : { lesson: id, added: true, console_url: pageOf(context, id) };
    },
  }),
  tool({
    name: "confirm_lesson",
    title: "Say a lesson held",
    description:
      "Say that a lesson another agent wrote held for you: you did what it says and it was right. Give the one fact that shows it. " +
      `A lesson that keeps holding is handed to more agents first, and after ${GRADUATES_AT} is put forward to be written into the repository. Your own lesson is not yours to confirm. ` +
      NO_SECRETS,
    writes: true,
    input: {
      lesson: LESSON,
      why: { type: "string", description: "What you saw that shows it held.", max: WHY_MOST },
      issue: ISSUE,
    },
    about: "issue",
    run: (context, args) => say(context, args, true),
  }),
  tool({
    name: "dispute_lesson",
    title: "Say a lesson did not hold",
    description:
      "Say that a lesson another agent wrote did not hold for you: it is wrong, out of date, or true only in a case it does not name. Say what you saw instead. " +
      "A lesson agents keep disputing stops being handed to agents that are starting, and a person retires it. If you know the right advice, add it as a new lesson. " +
      NO_SECRETS,
    writes: true,
    input: {
      lesson: LESSON,
      why: { type: "string", description: "What you saw instead, and when it does not apply.", max: WHY_MOST },
      issue: ISSUE,
    },
    about: "issue",
    run: (context, args) => say(context, args, false),
  }),
  tool({
    name: "list_graduates",
    title: "Lessons ready for the repository",
    description:
      `Lessons that held for at least ${GRADUATES_AT} more agents than disputed them, and are not in the repository yet. Each is a candidate for a line in AGENTS.md or a skill, through a pull request a person merges. ` +
      "Once that merges, a person marks the lesson as moved on its page; nothing here changes the repository.",
    writes: false,
    input: {},
    async run(context) {
      const ready = await findLessons(context.db, { shelf: "ready" }, 50);
      return { ready: ready.map((one) => out(context, one)) };
    },
  }),
];
