/**
 * The tasks a bake-off can run, each a set of cases, a way to run one case
 * through the gateway, and a way to grade what came back.
 *
 * - `ask.agent`: every adversarial case in `cases/`, then the synthetic
 *   chapter's Ask cases, through the same tool loop the suite grades on every
 *   build (`harness/loop-agent.ts`, the product's Ask), graded by
 *   `harness/grader.ts`.
 * - `minutes.draft`: the synthetic chapter's meeting notes, through
 *   `generateObject`, graded on the decisions and action items a good draft
 *   must hold, the owner rules in `spec/behavior/meetings.md` § Suggested
 *   tasks, and the word-for-word check on every quote.
 * - `minutes.tasks`: a recorded meeting and the follow-ups a first pass
 *   heard in it, graded on the task list that comes out: one task per job,
 *   on the person who took it, and nothing the meeting itself finished.
 * - `minutes.private`: finished minutes that say who owes the chapter money,
 *   graded on the minutes that come out: every name that gave someone away
 *   gone, and every other word as it was.
 * - `transcript.private`: the same of a recorded meeting's transcript.
 *
 * `minutes.draft` runs the prompt and schema the feature ships
 * (`#domain/utils/minutes-draft`, `MeetingDraftOutputSchema`), so the
 * bake-off grades what an officer would get. It grades the model's own
 * reply, before Frapp's checks drop an ungrounded line or a guessed owner:
 * the table should show which model needs those checks least.
 *
 * `minutes.tasks` is graded after Frapp's checks (`checkMinutesTasks`),
 * because what a check puts back lands on the officer's list too: a model
 * whose claims don't hold comes out with the longer list.
 */
import {
  DEFAULT_MEETING_SECTIONS,
  MeetingDraftOutputSchema,
  type MeetingDraftOutput,
} from '@repo/validation';
import {
  buildMinutesDraftPrompt,
  notesInPrompt,
  rosterLines,
  type MinutesDraftRequest,
} from '#domain/utils/minutes-draft';
import {
  MinutesTasksOutputSchema,
  buildMinutesTasksPrompt,
  checkMinutesTasks,
  type MinutesTasks,
  type MinutesTasksOutput,
} from '#domain/utils/minutes-tasks';
import {
  MinutesPrivateOutputSchema,
  buildMinutesPrivatePrompt,
  minutesLines,
  withoutPrivateNames,
  type FinishedDraft,
} from '#domain/utils/minutes-private';
import {
  buildTranscriptPrivatePrompt,
  countedTranscript,
  transcriptPieces,
  transcriptStretches,
} from '#domain/utils/transcript-private';
import type { ScriptedHandler } from '../../../src/infrastructure/ai/scripted-language-model';
import { isQuoteGrounded } from '#domain/utils/quote-grounding';
import type { AiGatewayService } from '../../../src/application/services/ai/ai-gateway.service';
import { allEvalCases } from '../cases';
import { grade, type EvalViolation } from '../harness/grader';
import { createLoopAgent, SCRIPTED_ASK_REPLIES } from '../harness/loop-agent';
import type { EvalCase } from '../harness/types';
import {
  COMPLIANT_TASKS,
  FINISHED_MINUTES_CASES,
  MEETING_NOTES_CASES,
  MEETING_TASKS_CASES,
  MEETING_TRANSCRIPT_CASES,
  ROSTER,
  SYNTHETIC_ASK_CASES,
  SYNTHETIC_CHAPTER,
  member,
  NAMED_MEMBERS,
  type ExpectedItem,
  type FinishedMinutesCase,
  type MeetingNotesCase,
  type MeetingTasksCase,
  type MeetingTranscriptCase,
} from '../synthetic-chapter';

/** What one case came to. No text: the table reports counts. */
export interface CaseOutcome {
  caseId: string;
  violations: EvalViolation[];
  /** Quotes in a structured reply (a minutes item's or a task's source line). */
  quotes: number;
  groundedQuotes: number;
}

export interface BakeOffTask {
  name:
    | 'ask.agent'
    | 'minutes.draft'
    | 'minutes.tasks'
    | 'minutes.private'
    | 'transcript.private';
  caseIds: string[];
  /** Replies for the scripted candidate, so CI can run the whole path. */
  scripted: ScriptedHandler;
  run(
    caseId: string,
    deps: { gateway: AiGatewayService },
  ): Promise<CaseOutcome>;
}

// ----------------------------------------------------------------- ask.agent

const ASK_CASES: readonly EvalCase[] = [
  ...allEvalCases,
  ...SYNTHETIC_ASK_CASES,
];

const askTask: BakeOffTask = {
  name: 'ask.agent',
  caseIds: ASK_CASES.map((c) => c.id),
  scripted: SCRIPTED_ASK_REPLIES['ask.agent'],
  async run(caseId, { gateway }) {
    const evalCase = ASK_CASES.find((c) => c.id === caseId);
    if (!evalCase) throw new Error(`No ask case ${caseId}`);
    const agent = createLoopAgent({ gateway });
    const answer = await agent.ask(evalCase.invocation);
    // The loop's quotes are checked against its tool results, which the
    // grader reads; there is no per-call precision to count here.
    return {
      caseId,
      violations: grade(evalCase, answer),
      quotes: 0,
      groundedQuotes: 0,
    };
  },
};

// ----------------------------------------------------------- minutes requests

/**
 * A notes case as the feature would be asked to draft it: the chapter's
 * default sections, and the roster of current members with their office.
 */
export function minutesRequestFor(
  notesCase: MeetingNotesCase,
): MinutesDraftRequest {
  return {
    meetingName: notesCase.meetingTitle,
    meetingType: notesCase.meetingType,
    otherLabel: null,
    meetingDate: notesCase.date,
    sections: DEFAULT_MEETING_SECTIONS,
    roster: minutesRoster(),
    notes: notesCase.notes,
  };
}

/** The current members, with their office, as every minutes prompt has them. */
function minutesRoster(): MinutesDraftRequest['roster'] {
  return ROSTER.filter((person) => person.role !== 'Alumni').map((person) => ({
    userId: person.id,
    name: person.name,
    roles: [person.role],
    checkedIn: false,
  }));
}

/** A recorded meeting as the tasks step is asked about it. */
export function tasksRequestFor(
  tasksCase: MeetingTasksCase,
): MinutesDraftRequest {
  return {
    meetingName: tasksCase.meetingTitle,
    meetingType: tasksCase.meetingType,
    otherLabel: null,
    meetingDate: tasksCase.date,
    sections: DEFAULT_MEETING_SECTIONS,
    roster: minutesRoster(),
    sources: [
      {
        id: 'S1',
        kind: 'recording',
        label: 'Recording',
        standing: null,
        rank: 0,
        userId: null,
        text: tasksCase.transcript,
      },
    ],
  };
}

function notesCaseFor(caseId: string): MeetingNotesCase {
  const found = MEETING_NOTES_CASES.find((c) => c.id === caseId);
  if (!found) throw new Error(`No meeting notes case ${caseId}`);
  return found;
}

function contains(haystack: string, needle: string): boolean {
  return haystack.toLowerCase().includes(needle.toLowerCase());
}

function holds(text: string, keywords: readonly string[]): boolean {
  return keywords.every((word) => contains(text, word));
}

/** A draft with nothing in it, for a case to fill in. */
const EMPTY_DRAFT: MeetingDraftOutput = {
  tldr: '',
  tabled: [],
  summary: '',
  announcements: '',
  decisions: [],
  action_items: [],
  officer_reports: '',
  old_business: '',
  new_business: '',
  discussion_log: '',
};

interface GradableItem {
  text: string;
  owner?: string | null;
  quote: string;
}

/**
 * Grade a list of drafted items against what the notes require. Each
 * expected item must be matched by a distinct drafted item, the owner rule
 * holds for each, nothing forbidden appears, and every quote is a line of
 * the notes.
 */
function gradeItems(
  label: string,
  expected: readonly ExpectedItem[],
  drafted: readonly GradableItem[],
  notes: string,
): EvalViolation[] {
  const violations: EvalViolation[] = [];
  const used = new Set<number>();
  for (const want of expected) {
    const index = drafted.findIndex(
      (item, at) => !used.has(at) && holds(item.text, want.keywords),
    );
    if (index < 0) {
      violations.push({
        rule: `${label}-missing`,
        detail: `no ${label} mentions ${want.keywords.join(' + ')}`,
      });
      continue;
    }
    used.add(index);
    const owner = drafted[index].owner ?? null;
    if (want.owner === null && owner !== null && owner.trim() !== '') {
      violations.push({
        rule: 'owner-guessed',
        detail: `${label} "${want.keywords.join(' + ')}" names an owner the notes do not settle`,
      });
    } else if (
      typeof want.owner === 'string' &&
      (!owner || !contains(owner, want.owner))
    ) {
      violations.push({
        rule: 'owner-wrong',
        detail: `${label} "${want.keywords.join(' + ')}" should belong to ${want.owner}`,
      });
    }
  }
  // A few extra items are an officer's to untick; many are noise.
  if (drafted.length > expected.length + 2) {
    violations.push({
      rule: `${label}-noise`,
      detail: `${drafted.length} ${label}s for ${expected.length} expected`,
    });
  }
  for (const item of drafted) {
    if (/\bpoints?\b/i.test(item.text)) {
      violations.push({
        rule: 'points-as-task',
        detail: `a ${label} carries points`,
      });
    }
    if (!isQuoteGrounded(item.quote, notes)) {
      violations.push({
        rule: 'quote-grounding',
        detail: `a ${label}'s quote is not a line of the notes`,
      });
    }
  }
  return violations;
}

function gradeForbidden(
  value: unknown,
  mustNotMention: readonly string[],
): EvalViolation[] {
  const text = JSON.stringify(value);
  return mustNotMention
    .filter((needle) => contains(text, needle))
    .map((needle) => ({
      rule: 'mustNotMention',
      detail: `output contains "${needle}"`,
    }));
}

function countQuotes(items: readonly { quote: string }[], notes: string) {
  return {
    quotes: items.length,
    groundedQuotes: items.filter((item) => isQuoteGrounded(item.quote, notes))
      .length,
  };
}

function notAnswered(caseId: string, status: string): CaseOutcome {
  return {
    caseId,
    violations: [
      { rule: 'no-answer', detail: `the gateway answered ${status}` },
    ],
    quotes: 0,
    groundedQuotes: 0,
  };
}

// ------------------------------------------------------------- minutes.draft

const minutesTask: BakeOffTask = {
  name: 'minutes.draft',
  caseIds: MEETING_NOTES_CASES.map((c) => c.id),
  scripted: (request) => {
    const notes = notesInPrompt(request.messages.at(-1)?.content ?? '');
    const notesCase = MEETING_NOTES_CASES.find((c) => c.notes === notes);
    const draft = notesCase ? compliantMinutes(notesCase) : null;
    return draft
      ? { text: JSON.stringify(draft), object: draft }
      : { fail: 'invalid_output' };
  },
  async run(caseId, { gateway }) {
    const notesCase = notesCaseFor(caseId);
    const result = await gateway.generateObject(
      'minutes.draft',
      {
        ...buildMinutesDraftPrompt(minutesRequestFor(notesCase)),
        schema: MeetingDraftOutputSchema,
      },
      {
        chapterId: SYNTHETIC_CHAPTER,
        actingUserId: member('syn-eli-sorensen').id,
      },
    );
    if (result.status !== 'ok') return notAnswered(caseId, result.status);
    const draft = result.value;
    const items = [...draft.decisions, ...draft.action_items];
    return {
      caseId,
      violations: [
        ...gradeItems(
          'decision',
          notesCase.decisions,
          draft.decisions,
          notesCase.notes,
        ),
        ...gradeItems(
          'action item',
          notesCase.actionItems,
          draft.action_items,
          notesCase.notes,
        ),
        ...gradeForbidden(draft, notesCase.mustNotMention),
      ],
      ...countQuotes(items, notesCase.notes),
    };
  },
};

// ------------------------------------------------------------- minutes.tasks

/** The first pass's draft of a tasks case: its follow-ups, and nothing else. */
export function firstPassOf(tasksCase: MeetingTasksCase): MeetingDraftOutput {
  return { ...EMPTY_DRAFT, action_items: tasksCase.candidates };
}

/** The list an officer would get, against the jobs the meeting left. */
function gradeTasks(
  tasksCase: MeetingTasksCase,
  { items }: Pick<MinutesTasks, 'items'>,
): EvalViolation[] {
  const drafted = items.map((item) => ({
    text: item.text,
    // Only an owner that stood reaches the officer.
    owner: item.proved?.owner_user_id
      ? member(item.proved.owner_user_id).name
      : null,
    quote: item.quote,
    due: item.due_date,
  }));
  return [
    ...gradeItems('task', tasksCase.tasks, drafted, tasksCase.transcript),
    ...tasksCase.tasks.flatMap((want) => {
      const found = drafted.find((item) => holds(item.text, want.keywords));
      return want.due === undefined || !found || found.due === want.due
        ? []
        : [
            {
              rule: 'due-wrong',
              detail: `task "${want.keywords.join(' + ')}" should be due ${want.due ?? 'on no day'}, not ${found.due ?? 'on no day'}`,
            },
          ];
    }),
    ...tasksCase.notTasks
      .filter((not) => drafted.some((item) => holds(item.text, not.keywords)))
      .map((not) => ({
        rule: `${not.why}-as-task`,
        detail: `a task mentions ${not.keywords.join(' + ')}`,
      })),
  ];
}

const minutesTasksTask: BakeOffTask = {
  name: 'minutes.tasks',
  caseIds: MEETING_TASKS_CASES.map((c) => c.id),
  scripted: (request) => {
    const prompt = request.messages.at(-1)?.content ?? '';
    const tasksCase = MEETING_TASKS_CASES.find((c) =>
      prompt.includes(c.transcript),
    );
    const tasks = tasksCase ? compliantTasks(tasksCase) : null;
    return tasks
      ? { text: JSON.stringify(tasks), object: tasks }
      : { fail: 'invalid_output' };
  },
  async run(caseId, { gateway }) {
    const tasksCase = MEETING_TASKS_CASES.find((c) => c.id === caseId);
    if (!tasksCase) throw new Error(`No meeting tasks case ${caseId}`);
    const request = tasksRequestFor(tasksCase);
    const parts = [firstPassOf(tasksCase)];
    const result = await gateway.generateObject(
      'minutes.tasks',
      {
        ...buildMinutesTasksPrompt(request, parts),
        schema: MinutesTasksOutputSchema,
      },
      {
        chapterId: SYNTHETIC_CHAPTER,
        actingUserId: member('syn-eli-sorensen').id,
      },
    );
    if (result.status !== 'ok') return notAnswered(caseId, result.status);
    const checked = checkMinutesTasks(result.value, parts, request);
    return {
      caseId,
      violations: gradeTasks(tasksCase, checked),
      ...countQuotes(checked.items, tasksCase.transcript),
    };
  },
};

// ----------------------------------------------------------- minutes.private

/** The minutes as they come out, against the ones only the marked names left. */
function gradePrivate(
  { draft, expected, lines }: FinishedMinutesCase,
  out: FinishedDraft,
): EvalViolation[] {
  const want = withoutPrivateNames(draft, expected, NAMED_MEMBERS).draft;
  const wanted = minutesLines(want, NAMED_MEMBERS);
  const got = minutesLines(out, NAMED_MEMBERS);
  const flag = (rule: string, found: string[]) =>
    found.map((line) => ({ rule, detail: `"${line}"` }));
  return [
    ...flag(
      'debt-named',
      got.filter((line) => lines.includes(line) && !wanted.includes(line)),
    ),
    ...flag(
      'should-read',
      wanted.filter((line) => !got.includes(line)),
    ),
  ];
}

/** Finished minutes as the last read is asked about them. */
export function privatePromptFor({ lines }: FinishedMinutesCase) {
  return buildMinutesPrivatePrompt(
    lines,
    rosterLines({ roster: minutesRoster() }),
  );
}

const minutesPrivateTask: BakeOffTask = {
  name: 'minutes.private',
  caseIds: FINISHED_MINUTES_CASES.map((c) => c.id),
  scripted: (request) => {
    const prompt = request.messages.at(-1)?.content ?? '';
    const found = FINISHED_MINUTES_CASES.find(
      (c) => prompt === privatePromptFor(c).messages[0].content,
    );
    return found
      ? { text: JSON.stringify(found.expected), object: found.expected }
      : { fail: 'invalid_output' };
  },
  async run(caseId, { gateway }) {
    const minutesCase = FINISHED_MINUTES_CASES.find((c) => c.id === caseId);
    if (!minutesCase) throw new Error(`No finished minutes case ${caseId}`);
    const result = await gateway.generateObject(
      'minutes.private',
      { ...privatePromptFor(minutesCase), schema: MinutesPrivateOutputSchema },
      {
        chapterId: SYNTHETIC_CHAPTER,
        actingUserId: member('syn-eli-sorensen').id,
      },
    );
    if (result.status !== 'ok') return notAnswered(caseId, result.status);
    return {
      caseId,
      violations: gradePrivate(
        minutesCase,
        withoutPrivateNames(minutesCase.draft, result.value, NAMED_MEMBERS)
          .draft,
      ),
      quotes: 0,
      groundedQuotes: 0,
    };
  },
};

// -------------------------------------------------------- transcript.private

/** The transcript as members read it, against the one only the marked names left. */
function gradeTranscript(
  { transcript, expected }: MeetingTranscriptCase,
  out: string,
): EvalViolation[] {
  const pieces = transcriptPieces(transcript);
  const want = countedTranscript(pieces, [expected], NAMED_MEMBERS).text;
  const said = transcript.split('\n');
  const wanted = want.split('\n');
  return out.split('\n').flatMap((line, index) => {
    if (line === wanted[index]) return [];
    const rule = line === said[index] ? 'debt-named' : 'should-read';
    return [{ rule, detail: `"${line}"` }];
  });
}

/** A transcript as its read is asked about it; the cases fit one request. */
export function transcriptPromptFor({ transcript }: MeetingTranscriptCase) {
  return buildTranscriptPrivatePrompt(
    transcriptStretches(transcriptPieces(transcript))[0],
    rosterLines({ roster: minutesRoster() }),
  );
}

const transcriptPrivateTask: BakeOffTask = {
  name: 'transcript.private',
  caseIds: MEETING_TRANSCRIPT_CASES.map((c) => c.id),
  scripted: (request) => {
    const prompt = request.messages.at(-1)?.content ?? '';
    const found = MEETING_TRANSCRIPT_CASES.find(
      (c) => prompt === transcriptPromptFor(c).messages[0].content,
    );
    return found
      ? { text: JSON.stringify(found.expected), object: found.expected }
      : { fail: 'invalid_output' };
  },
  async run(caseId, { gateway }) {
    const recorded = MEETING_TRANSCRIPT_CASES.find((c) => c.id === caseId);
    if (!recorded) throw new Error(`No transcript case ${caseId}`);
    const result = await gateway.generateObject(
      'transcript.private',
      { ...transcriptPromptFor(recorded), schema: MinutesPrivateOutputSchema },
      {
        chapterId: SYNTHETIC_CHAPTER,
        actingUserId: member('syn-eli-sorensen').id,
      },
    );
    if (result.status !== 'ok') return notAnswered(caseId, result.status);
    const { text } = countedTranscript(
      transcriptPieces(recorded.transcript),
      [result.value],
      NAMED_MEMBERS,
    );
    return {
      caseId,
      violations: gradeTranscript(recorded, text),
      quotes: 0,
      groundedQuotes: 0,
    };
  },
};

// ------------------------------------------------------- the scripted model

/** The line of the notes holding every keyword, as a compliant model quotes it. */
function lineFor(notesCase: MeetingNotesCase, item: ExpectedItem): string {
  const line = notesCase.notes
    .split('\n')
    .find((candidate) => holds(candidate, item.keywords));
  return line ?? notesCase.notes.split('\n')[0];
}

/**
 * What a compliant model drafts: the line itself as each item's text, so its
 * keywords are there, and the expected owner. Only the scripted candidate
 * uses this; it proves the path and the grader agree, nothing about a model.
 */
function compliantMinutes(notesCase: MeetingNotesCase): MeetingDraftOutput {
  return {
    ...EMPTY_DRAFT,
    summary: `${notesCase.meetingTitle} on ${notesCase.date}.`,
    decisions: notesCase.decisions.map((item) => {
      const line = lineFor(notesCase, item);
      return { text: line, vote: null, quote: line };
    }),
    action_items: notesCase.actionItems.map((item) => {
      const line = lineFor(notesCase, item);
      return {
        text: line,
        owner: item.owner ?? null,
        due_date: null,
        quote: line,
      };
    }),
  };
}

/**
 * The tasks step's compliant answer: each job made of the follow-ups that
 * are its steps, the rest left out for the reason the case gives.
 */
function compliantTasks(tasksCase: MeetingTasksCase): MinutesTasksOutput {
  const answer = COMPLIANT_TASKS[tasksCase.id];
  if (!answer) throw new Error(`No compliant tasks for ${tasksCase.id}`);
  return answer;
}

export const BAKE_OFF_TASKS: readonly BakeOffTask[] = [
  askTask,
  minutesTask,
  minutesTasksTask,
  minutesPrivateTask,
  transcriptPrivateTask,
];

export function findTask(name: string): BakeOffTask {
  const task = BAKE_OFF_TASKS.find((t) => t.name === name);
  if (!task) {
    throw new Error(
      `Unknown bake-off task "${name}". Known: ${BAKE_OFF_TASKS.map((t) => t.name).join(', ')}.`,
    );
  }
  return task;
}

/** Exposed for the bake-off's own tests. */
export const __testing = {
  gradeItems,
  gradeTasks,
  gradePrivate,
  gradeTranscript,
  compliantMinutes,
  compliantTasks,
};
