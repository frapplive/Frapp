import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import { TaskStatus } from '#domain/entities/task.entity';
import { MemberService } from '../../../member.service';
import { TaskReadService } from '../../../task-read.service';
import type {
  AgentReadTool,
  AgentToolContext,
  AgentToolResult,
} from '../agent-tool';
import {
  count,
  fitRows,
  found,
  listSourceId,
  liveSource,
  longDay,
  nothing,
  People,
  quoted,
  todayLine,
} from './chapter-tool-kit';
import {
  aboutPart,
  ASSIGNED_ONLY_NOTE,
  assignedByPart,
  awaitsConfirm,
  dueFirst,
  fitTasks,
  isPastDue,
  latestFinishFirst,
  dueWords,
} from './task-lines';

/** How many of the asker's tasks are read, and how many shown. */
const READ_LIMIT = 100;
const SHOWN_LIMIT = 40;
const DONE_LIMIT = 20;

const input = z.object({
  status: z
    .enum(['unfinished', 'done'])
    .default('unfinished')
    .describe(
      'unfinished: what the member still has to do, plus what they marked done that an officer has not confirmed yet. done: tasks they finished, the latest finish first, out of their twenty newest.',
    ),
});
type Args = z.infer<typeof input>;

/**
 * The asker's own tasks: `GET /v1/tasks` as a member without `tasks:manage`
 * reads it. An officer asking about "my tasks" gets theirs too, not the
 * chapter's; `chapter_tasks` is the tool for everyone's.
 */
@Injectable()
export class MyTasksAgentTool implements AgentReadTool<Args> {
  readonly name = 'my_tasks';
  readonly description =
    "The asking member's own tasks: what is assigned to them, who assigned it, when each is due, and whether it is past due, sent back or waiting for an officer to confirm. Use it for what they need to do, and before suggesting a task so it is not one they already have.";
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'tasks';
  readonly effect = 'read' as const;
  readonly input = input;
  readonly reading = 'Reading your tasks';

  constructor(
    private readonly taskReads: TaskReadService,
    private readonly members: MemberService,
  ) {}

  async run(args: Args, context: AgentToolContext): Promise<AgentToolResult> {
    const { chapterId, userId, timeZone } = context;
    const done = args.status === 'done';
    // `false` keeps the read to the asker whoever they are.
    const [mine, roster] = await Promise.all([
      this.taskReads.list(chapterId, userId, false, {
        confirmed: done,
        limit: done ? DONE_LIMIT : READ_LIMIT,
      }),
      this.members.findRosterByChapter(chapterId),
    ]);
    if (mine.length === 0) {
      return nothing(
        context,
        done
          ? 'This member has no finished tasks.'
          : `This member has no unfinished tasks. ${ASSIGNED_ONLY_NOTE}`,
      );
    }
    const people = new People(roster);

    if (done) {
      // The read is newest created first; the list is latest finish first.
      const rows = [...mine].sort(latestFinishFirst).map((task) => {
        const parts = [
          `${quoted(task.title)}: finished${task.confirmed_at ? ` on ${longDay(task.confirmed_at, timeZone)}` : ''}`,
          assignedByPart(task, people, 'you'),
          task.point_reward ? `Worth ${task.point_reward} points` : null,
        ];
        return `${parts.filter(Boolean).join('. ')}.`;
      });
      const summary = [
        todayLine(context),
        `${count(rows.length, 'finished task')} of this member's, the latest finish first.`,
      ];
      const shown = fitRows(summary, rows, DONE_LIMIT);
      return found(
        context,
        liveSource({
          id: listSourceId(this.name, 'done'),
          kind: 'tasks',
          audience: { type: 'asker' },
          title: 'Your tasks',
          detail: 'Finished',
          page: 'tasks',
          lines: [...summary, ...shown],
        }),
        people,
        mine.length >= DONE_LIMIT
          ? `Only the ${DONE_LIMIT} most recently created finished tasks are read, so an older task finished lately may be missing.`
          : null,
      );
    }

    const open = mine
      .filter((task) => !awaitsConfirm(task))
      .sort(dueFirst(timeZone));
    const waiting = mine.filter(awaitsConfirm);
    const pastDue = open.filter(isPastDue).length;
    const rowsWith = (aboutMax: number) =>
      [...open, ...waiting].map((task) => {
        const steps = task.subtasks ?? [];
        const parts = [
          `${quoted(task.title)}: ${dueWords(task, timeZone)}`,
          awaitsConfirm(task)
            ? 'You marked it done and it is waiting for an officer to confirm'
            : isPastDue(task)
              ? 'It is past due'
              : task.stored_status === TaskStatus.IN_PROGRESS
                ? 'You have started it'
                : 'Not started',
          !awaitsConfirm(task) && task.sent_back_at
            ? `An officer sent it back${task.sent_back_reason ? `, saying ${quoted(task.sent_back_reason)}` : ''}`
            : null,
          assignedByPart(task, people, 'you'),
          steps.length > 0
            ? `${steps.filter((step) => step.done_at).length} of ${steps.length} steps checked off`
            : null,
          task.point_reward ? `Worth ${task.point_reward} points` : null,
          aboutPart(task, aboutMax),
        ];
        return `${parts.filter(Boolean).join('. ')}.`;
      });
    const summary = [
      todayLine(context),
      `You have ${count(open.length, 'open task')}.`,
      `Past due: ${pastDue}.`,
      `Marked done and waiting for an officer to confirm: ${waiting.length}.`,
      // Said outright, so "which is due first" is read and not worked out
      // from a list of dates.
      ...(open.length > 1
        ? [
            `The one due first is ${quoted(open[0].title)}, ${dueWords(open[0], timeZone)}.`,
          ]
        : []),
    ];
    const { rows, shown } = fitTasks(rowsWith, summary, SHOWN_LIMIT);
    const cut = rows.length - shown.length;
    const cutLine =
      cut > 0
        ? `${count(cut, 'more task')} of yours not listed here. The Tasks page has all of them.`
        : null;
    const notes = [
      cutLine ? `Showing ${shown.length} of ${rows.length} tasks.` : null,
      mine.length >= READ_LIMIT
        ? `Only the newest ${READ_LIMIT} unfinished tasks are read, so the counts may be short.`
        : null,
      ASSIGNED_ONLY_NOTE,
    ].filter(Boolean);
    return found(
      context,
      liveSource({
        id: listSourceId(this.name),
        kind: 'tasks',
        audience: { type: 'asker' },
        title: 'Your tasks',
        page: 'tasks',
        lines: [...summary, ...shown, ...(cutLine ? [cutLine] : [])],
        // The rows are the open tasks first, in this order.
        tasks: open.slice(0, shown.length).map((task, index) => ({
          id: task.id,
          title: task.title,
          named: quoted(task.title),
          line: shown[index],
        })),
      }),
      people,
      notes.join(' '),
    );
  }
}
