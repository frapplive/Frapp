import { Injectable } from '@nestjs/common';
import {
  EVENT_LINK_PATH,
  guessMeetingType,
  isModuleEnabled,
  MEETING_TEXT_MAX_LENGTH,
  meetingDueLabel,
  meetingSectionHasContent,
  meetingSectionLabel,
  meetingTypeLabel,
  minutesActionMeta,
  minutesActionOwner,
  minutesTldrLines,
  minutesWebHref,
  readMeetingContent,
  shownMeetingSections,
  SUGGESTION_KIND_COPY,
  type MeetingActionItem,
  type MeetingContent,
  type MeetingDecision,
  type MeetingSectionKey,
  type MeetingType,
} from '@repo/validation';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import type { MeetingWithoutTranscript } from '#domain/entities/meeting.entity';
import { localDateIn } from '#domain/utils/zoned-time';
import {
  dayArg,
  plainName,
  quoted,
  wordsArg,
} from '../../ask/agent/tools-chapter/chapter-tool-kit';
import {
  coreReadings,
  nameCore,
} from '../../ask/agent/tools-chapter/event-lines';
import {
  flat,
  recordId,
} from '../../ask/agent/tools-conversations/conversation-lines';
import { nameInLine, oneLine } from '../../ask/ask-lines';
import {
  MeetingTaskSuggestionsService,
  type ActionItemTask,
} from '../../meeting-task-suggestions.service';
import { MeetingService } from '../../meeting.service';
import { MemberService } from '../../member.service';
import {
  capped,
  item,
  type AppAnswer,
  type AppAnswerItem,
} from '../app-answer';
import type { AppTool, AppToolContext } from '../app-tool';
import { covers, inFull, meetingName, minutesLines } from './minutes-lines';
import { cardDay, today } from './when';

/** How many other meetings are named beside an answer, or in place of one. */
const NAMED = 8;

const input = z.object({
  meeting: wordsArg(
    'Which meeting, by its kind or name, such as chapter, exec or cabinet. Or meeting:<id> from an earlier answer. Empty for any.',
    120,
  ),
  about: wordsArg(
    'A word or two the meeting must have covered, such as formal. Empty for any.',
  ),
  on: dayArg('The day of the meeting, YYYY-MM-DD. Empty for the latest.'),
  whole: z
    .boolean()
    .default(false)
    .describe(
      'true for every part of the minutes as written, the notes, reports and summary included. false for only what was decided and who does what next.',
    ),
});
type Args = z.infer<typeof input>;

/**
 * One meeting's posted minutes, by the rule for reading them in Frapp
 * (`MeetingService.listAllPosted` and `get`): what was decided and who does what next.
 */
@Injectable()
export class MinutesAppTool implements AppTool<Args> {
  readonly name = 'meeting_minutes';
  readonly title = 'What was decided';
  readonly description =
    "What a meeting decided and who is doing what next, from its posted minutes: the decisions with their votes, and the next steps with who owns them and when they're due. Set whole to read all of the minutes, notes and reports included. Finds the latest meeting that fits, or the one on a day.";
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'meetings';
  readonly input = input;

  constructor(
    private readonly meetings: MeetingService,
    private readonly members: MemberService,
    private readonly tasks: MeetingTaskSuggestionsService,
  ) {}

  async run(args: Args, context: AppToolContext): Promise<AppAnswer> {
    const { chapterId, userId, timeZone } = context;
    const posted = await this.meetings.listAllPosted(chapterId, userId);
    const fits = this.fitting(posted, args, context);
    const dayOf = (row: MeetingWithoutTranscript) =>
      localDateIn(new Date(row.event_start_time), timeZone);
    const [meeting, ...others] = fits;
    if (!meeting) return this.choices(posted, 'none', context);
    if (args.on && others.length > 0) {
      return this.choices(fits, 'several', context);
    }

    const [{ content, sections }, roster, tasks] = await Promise.all([
      this.meetings.get(chapterId, meeting.id, userId),
      this.members.findRosterByChapter(chapterId),
      isModuleEnabled(context.chapter.enabled_modules ?? null, 'tasks')
        ? this.tasks.actionItemTasks(chapterId, meeting.id, userId)
        : [],
    ]);
    const names = new Map(
      roster.map((entry) => [entry.user_id, nameInLine(entry.display_name)]),
    );
    const taskOf = new Map(tasks.map((task) => [task.index, task]));
    const list = <T>(rows: readonly T[]) =>
      args.whole ? { shown: [...rows], more: 0 } : capped(rows);
    const decisions = list(
      matchesFirst(
        content.decisions,
        (row) => `${row.headline ?? ''} ${row.text}`,
        args.about,
      ).map(decisionItem),
    );
    // An item that only tells someone something is that person's message,
    // not a next step.
    const steps = list(
      matchesFirst(
        content.action_items
          .map((row, index) => ({ row, task: taskOf.get(index) }))
          .filter(({ row }) => !row.tell),
        ({ row }) => row.text,
        args.about,
      ).map(({ row, task }) => stepItem(row, task, names, context)),
    );
    const inShort = minutesTldrLines(content.tldr)
      .map((line) => flat(line, MEETING_TEXT_MAX_LENGTH))
      .map((line) => (/[.!?…]$/.test(line) ? line : `${line}.`));
    const empty = decisions.shown.length + steps.shown.length === 0;
    // Words written in a section the chapter has since turned off still count.
    const unread = shownMeetingSections(sections, content).filter(
      (key) => !READ_HERE.has(key) && meetingSectionHasContent(content, key),
    );
    // What was asked by name has every other that fits it. What wasn't has
    // the ones that are just as much the latest.
    const beside = args.meeting
      ? others
      : others.filter((row) => dayOf(row) === dayOf(meeting));
    const called =
      args.meeting && !args.on && !recordId(args.meeting, 'meeting')
        ? byName(posted, args.meeting)
        : posted;
    const newer = posted.filter(
      (row) =>
        !called.includes(row) &&
        row.event_start_time > meeting.event_start_time,
    );
    return {
      title: `${oneLine(meeting.event_name)} minutes`,
      detail: cardDay(
        localDateIn(new Date(meeting.event_start_time), timeZone),
        context,
      ),
      groups: [
        { heading: 'Decisions', items: decisions.shown },
        { heading: 'Next steps', items: steps.shown },
        ...(args.whole ? otherParts(content, context) : []),
      ].filter((group) => group.items.length > 0),
      more: decisions.more + steps.more,
      note:
        [
          `Kind of meeting: ${meetingTypeLabel(meeting.meeting_type, meeting.other_label)}.`,
          empty ? 'These minutes list no decisions or next steps.' : null,
          inShort.length > 0 ? `In short: ${inShort.join(' ')}` : null,
          !args.whole && unread.length > 0
            ? `Not in this answer, but in the minutes: ${unread.map(meetingSectionLabel).join(', ')}.`
            : null,
          !args.whole && unread.length + decisions.more + steps.more > 0
            ? `Ask again for meeting:${meeting.id} with whole set to true to read all of it.`
            : null,
          beside.length > 0
            ? `Other posted minutes fit too: ${this.named(beside, context)}. Ask again with one of those if the person meant it.`
            : null,
          newer.length > 0
            ? `These are newer, under other names: ${this.named(newer, context)}.`
            : null,
        ]
          .filter(Boolean)
          .join(' ') || null,
      open: { label: 'Read the minutes', url: minutesWebHref(meeting.id) },
    };
  }

  /** The posted minutes that fit all of what was asked, newest first. */
  private fitting(
    posted: readonly MeetingWithoutTranscript[],
    args: Args,
    { timeZone }: AppToolContext,
  ): MeetingWithoutTranscript[] {
    const id = recordId(args.meeting, 'meeting');
    if (id) return posted.filter((row) => row.id === id);
    const onDay = args.on
      ? posted.filter(
          (row) =>
            localDateIn(new Date(row.event_start_time), timeZone) === args.on,
        )
      : posted;
    return byName(onDay, args.meeting).filter(
      (row) =>
        !args.about ||
        covers(coveredWords(readMeetingContent(row.content)), args.about),
    );
  }

  /** `"Cabinet", 2026-12-14 (meeting:<id>); ...`, the first few. */
  private named(
    rows: readonly MeetingWithoutTranscript[],
    { timeZone }: AppToolContext,
  ): string {
    const named = rows
      .slice(0, NAMED)
      .map(
        (row) =>
          `${quoted(meetingName(row))}, ${localDateIn(new Date(row.event_start_time), timeZone)} (meeting:${row.id})`,
      );
    const more = rows.length - named.length;
    return `${named.join('; ')}${more > 0 ? `; and ${more} more` : ''}`;
  }

  /** Several were on the day that was named, or none fits. */
  private choices(
    rows: readonly MeetingWithoutTranscript[],
    why: 'several' | 'none',
    context: AppToolContext,
  ): AppAnswer {
    const listed = this.named(rows, context);
    const several = why === 'several';
    return {
      title: several
        ? 'Which meeting?'
        : rows.length > 0
          ? 'No minutes found'
          : 'No posted minutes yet',
      detail: oneLine(context.chapter.name),
      groups: several
        ? [
            {
              heading: null,
              items: rows.slice(0, NAMED).map((row) =>
                item('event', oneLine(row.event_name), {
                  date: localDateIn(
                    new Date(row.event_start_time),
                    context.timeZone,
                  ),
                  detail: meetingTypeLabel(row.meeting_type, row.other_label),
                }),
              ),
            },
          ]
        : [],
      more: several ? Math.max(0, rows.length - NAMED) : 0,
      note: several
        ? `More than one meeting that day has minutes: ${listed}. Read each one with its id, or ask the person which.`
        : rows.length > 0
          ? `No posted minutes this person can read fit that. The latest are: ${listed}.`
          : null,
      open: { label: 'Open in Frapp', url: EVENT_LINK_PATH },
    };
  }
}

/** Words that, with no others, ask for a kind of meeting: "e-board". */
const KIND_WORDS: ReadonlySet<string> = new Set(
  'board body cabinet chapter chapters committee committees e eboard exec executive executives gbm general gm officer officers'.split(
    ' ',
  ),
);

/**
 * The minutes a name asks for, in the order given: what is called that, else
 * what has it in its name. "Exec" asks for a kind of meeting, whatever each is
 * called. Another word for a kind, such as "cabinet" or "e-board", does too
 * where no meeting is called that. A longer name, such as "recording
 * committee", is one meeting's own and never stands for its kind.
 */
function byName(
  rows: readonly MeetingWithoutTranscript[],
  asked: string,
): MeetingWithoutTranscript[] {
  const core = nameCore(asked);
  // Nothing was named, or only "the last meeting".
  if (!core) return [...rows];
  const [called = []] = coreReadings(rows, (row) => row.event_name, asked);
  const [labelled = []] = coreReadings(
    rows,
    (row) => row.other_label ?? '',
    asked,
  );
  const [, within = [], scattered = []] = coreReadings(
    rows,
    meetingName,
    asked,
  );
  const kind = core.split(' ').every((word) => KIND_WORDS.has(word))
    ? guessMeetingType(asked)
    : 'other';
  const ofKind =
    kind === 'other' ? [] : rows.filter((row) => kindOf(row) === kind);
  const exact = [...called, ...labelled];
  const readings =
    core === plainName(meetingTypeLabel(kind))
      ? [[...ofKind, ...exact], within, scattered]
      : [exact, ofKind, within, scattered];
  const fits = new Set(readings.find(({ length }) => length > 0));
  return rows.filter((row) => fits.has(row));
}

/**
 * The kind of meeting it was. Filed as Other, the label an officer gave it
 * says, or its event's name when it has none.
 */
function kindOf(row: MeetingWithoutTranscript): MeetingType {
  return row.meeting_type === 'other'
    ? guessMeetingType(row.other_label?.trim() || row.event_name)
    : row.meeting_type;
}

/** The sections an answer is made from. */
const READ_HERE: ReadonlySet<MeetingSectionKey> = new Set([
  'tldr',
  'decisions',
  'action_items',
]);

/** The rest of the minutes as written, each part under its heading. */
function otherParts(
  content: MeetingContent,
  context: AppToolContext,
): AppAnswer['groups'] {
  const parts = new Map<string, AppAnswerItem[]>();
  for (const { heading, text } of minutesLines(
    { ...content, decisions: [], action_items: [] },
    context,
  )) {
    const name = oneLine(text);
    const items = parts.get(heading) ?? [];
    items.push(
      item('step', name, { full: inFull(name, text, MEETING_TEXT_MAX_LENGTH) }),
    );
    parts.set(heading, items);
  }
  return [...parts].map(([heading, items]) => ({ heading, items }));
}

/** The words of the minutes a person would name a meeting's subject by. */
function coveredWords(content: MeetingContent): string {
  return [
    content.tldr,
    content.summary,
    ...content.decisions.flatMap((row) => [row.headline ?? '', row.text]),
    ...content.action_items.filter((row) => !row.tell).map((row) => row.text),
  ].join(' ');
}

/** What the question is about before the rest, each in the minutes' order. */
function matchesFirst<T>(
  rows: readonly T[],
  textOf: (row: T) => string,
  about: string,
): T[] {
  if (!about) return [...rows];
  const hit = (row: T) => covers(textOf(row), about);
  return [...rows.filter(hit), ...rows.filter((row) => !hit(row))];
}

function decisionItem(row: MeetingDecision): AppAnswerItem {
  const name = oneLine(row.headline) || oneLine(row.text);
  return item('decision', name, {
    detail: row.vote
      ? `${row.vote.for} to ${row.vote.against}${row.vote.abstain > 0 ? `, ${row.vote.abstain} abstained` : ''}`
      : null,
    full: inFull(name, row.text),
  });
}

/**
 * A next step in the words of the minutes' own page (`minutesTasksOf`): whose
 * it is, by the task made from it, else by the minutes, and where it stands.
 */
function stepItem(
  row: MeetingActionItem,
  task: ActionItemTask | undefined,
  names: ReadonlyMap<string, string>,
  context: AppToolContext,
): AppAnswerItem {
  const name = oneLine(row.text);
  const now = new Date(`${today(context)}T12:00:00`);
  if (task?.event) {
    const { start_date, start_time } = task.event;
    return item('step', name, {
      detail: [
        SUGGESTION_KIND_COPY.event,
        start_date
          ? meetingDueLabel(start_date, now)
          : cardDay(
              localDateIn(new Date(start_time), context.timeZone),
              context,
            ),
      ].join(' · '),
      full: inFull(name, row.text),
    });
  }
  const nameOf = (id: string) => names.get(id) || 'A former member';
  const tasked = task?.who.assignee_ids ?? [];
  const people =
    tasked.length > 0
      ? tasked
      : row.assignee_ids?.length
        ? row.assignee_ids
        : row.owner_user_id
          ? [row.owner_user_id]
          : [];
  const overdue = task?.status === 'overdue';
  const meta = minutesActionMeta({
    owner: minutesActionOwner({
      item: row,
      task: task ?? null,
      group: task?.group ?? null,
      nameOf,
    }),
    dueLabel: row.due_date ? meetingDueLabel(row.due_date, now) : null,
    group: task?.group ?? null,
    done: task?.done ?? false,
    overdue,
  });
  return item('step', name, {
    person: people.map((id) => names.get(id)).find(Boolean) ?? null,
    // A late task's day may have moved since the minutes named one.
    date: overdue ? null : row.due_date,
    detail: task?.done ? `${meta} · Done` : meta,
    full:
      [
        inFull(name, row.text),
        // The line above names two or three and counts the rest.
        people.length > 3 ? `For: ${people.map(nameOf).join(', ')}.` : null,
      ]
        .filter(Boolean)
        .join(' ') || null,
  });
}
