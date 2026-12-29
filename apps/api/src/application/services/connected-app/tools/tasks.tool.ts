import { Injectable } from '@nestjs/common';
import { tasksWebHref } from '@repo/validation';
import { z } from 'zod';
import { SystemPermissions, WILDCARD } from '#domain/constants/permissions';
import { TaskStatus, type TaskView } from '#domain/entities/task.entity';
import { localDateIn } from '#domain/utils/zoned-time';
import {
  dayArg,
  matchedNote,
  matchMembers,
  People,
  plainName,
  wordsArg,
} from '../../ask/agent/tools-chapter/chapter-tool-kit';
import {
  awaitsConfirm,
  dueDay,
  dueFirst,
  isPastDue,
  latestFinishFirst,
} from '../../ask/agent/tools-chapter/task-lines';
import { oneLine } from '../../ask/ask-lines';
import { MemberService } from '../../member.service';
import { TaskAudienceService } from '../../task-audience.service';
import { TaskReadService } from '../../task-read.service';
import {
  capped,
  item,
  type AppAnswer,
  type AppAnswerItem,
} from '../app-answer';
import type { AppTool, AppToolContext } from '../app-tool';
import { cardDay, daysLate } from './when';

/** How many finished tasks are read, newest first. A chapter has years of them. */
const DONE_READ = 500;

const input = z.object({
  whose: wordsArg(
    "Whose tasks: me for the person asking, or a member's name. Empty for everyone's.",
  ),
  state: z
    .enum(['open', 'past_due', 'waiting', 'done'])
    .default('open')
    .describe(
      'open: not marked done, late ones first. past_due: only the late ones. waiting: marked done, and an officer has yet to confirm it. done: confirmed, the latest finish first.',
    ),
  due_from: dayArg(
    'Only tasks due on or after this day, YYYY-MM-DD. Empty for any.',
  ),
  due_to: dayArg(
    'Only tasks due on or before this day, YYYY-MM-DD. Empty for any.',
  ),
});
type Args = z.infer<typeof input>;

const IN_STATE: Record<Args['state'], (task: TaskView) => boolean> = {
  open: (task) => !awaitsConfirm(task),
  past_due: isPastDue,
  waiting: awaitsConfirm,
  done: () => true,
};

const TITLE: Record<Args['state'], (count: number) => string> = {
  open: (count) =>
    count === 0
      ? 'No open tasks'
      : `${count} open ${count === 1 ? 'task' : 'tasks'}`,
  past_due: (count) => (count === 0 ? 'Nothing past due' : `${count} past due`),
  waiting: (count) =>
    count === 0
      ? 'Nothing waiting to be confirmed'
      : `${count} waiting to be confirmed`,
  done: (count) => (count === 0 ? 'No finished tasks' : `${count} done`),
};

/**
 * The chapter's tasks as the Tasks board reads them (`GET /v1/tasks`):
 * everyone's for a member who manages tasks, and for anyone else their own and
 * the ones their groups follow.
 */
@Injectable()
export class TasksAppTool implements AppTool<Args> {
  readonly name = 'tasks';
  readonly title = 'Tasks';
  readonly description =
    "Tasks by whose they are, when they're due and where they stand: what one member has to do, what is past due and by how long, what is due before a day, what waits for an officer to confirm, or what got done.";
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'tasks';
  readonly input = input;

  constructor(
    private readonly tasks: TaskReadService,
    private readonly audiences: TaskAudienceService,
    private readonly members: MemberService,
  ) {}

  async run(args: Args, context: AppToolContext): Promise<AppAnswer> {
    const { chapterId, userId, timeZone, permissions } = context;
    const manages =
      permissions.has(WILDCARD) ||
      permissions.has(SystemPermissions.TASKS_MANAGE);
    const done = args.state === 'done';
    const [all, roster] = await Promise.all([
      // Newest first, so only finished ones are cut: a cut to the rest would
      // drop the oldest, which are the latest.
      this.tasks.list(
        chapterId,
        userId,
        manages,
        done ? { confirmed: true, limit: DONE_READ } : { confirmed: false },
        manages ? [] : await this.audiences.followEntriesOf(chapterId, userId),
      ),
      this.members.findRosterByChapter(chapterId),
    ]);
    const people = new People(roster);
    const own = plainName(args.whose) === 'me';
    const owners = args.whose && !own ? matchMembers(roster, args.whose) : null;
    const open = {
      label: 'Open tasks',
      url: tasksWebHref(manages && !own ? 'chapter' : 'mine'),
    };
    if (owners?.matches.length === 0) {
      return {
        title: 'No member by that name',
        detail: oneLine(context.chapter.name),
        groups: [],
        more: 0,
        note: 'Ask the person how the name is spelled in Frapp.',
        open,
      };
    }
    const ids = new Set(
      own ? [userId] : owners?.matches.map((owner) => owner.user_id),
    );
    const due = (task: TaskView) => {
      const day = dueDay(task, timeZone);
      return (
        (!args.due_from || (day !== null && day >= args.due_from)) &&
        (!args.due_to || (day !== null && day <= args.due_to))
      );
    };
    const fits = all
      .filter(
        (task) =>
          IN_STATE[args.state](task) &&
          (ids.size === 0 || ids.has(task.assignee_id)) &&
          due(task),
      )
      .sort(done ? latestFinishFirst : dueFirst(timeZone));
    const { shown, more } = capped(fits);
    const undated =
      args.due_from || args.due_to
        ? 0
        : fits.filter((task) => dueDay(task, timeZone) === null).length;
    return {
      title: TITLE[args.state](fits.length),
      detail:
        owners?.matches.length === 1
          ? people.name(owners.matches[0].user_id)
          : oneLine(context.chapter.name),
      groups:
        shown.length > 0
          ? [
              {
                heading: null,
                items: shown.map((task) =>
                  this.row(task, own ? null : people, context),
                ),
              },
            ]
          : [],
      more,
      note:
        [
          manages || own
            ? null
            : 'The person asking sees their own tasks and the ones their groups follow, so other members may have more.',
          owners ? matchedNote(owners, people) : null,
          undated > 0
            ? `${undated} of them ${undated === 1 ? 'has' : 'have'} no due date.`
            : null,
          more > 0
            ? `The first ${shown.length} are here. Ask again ${ids.size === 1 ? '' : "for one person's, or "}by due day, for the others.`
            : null,
          done && all.length >= DONE_READ
            ? `Only the ${DONE_READ} newest finished tasks were looked at, so an older one may be missing.`
            : null,
        ]
          .filter(Boolean)
          .join(' ') || null,
      open,
    };
  }

  /** `people` is null for the asker's own, which are all one person's. */
  private row(
    task: TaskView,
    people: People | null,
    context: AppToolContext,
  ): AppAnswerItem {
    const day = dueDay(task, context.timeZone);
    const person = people?.has(task.assignee_id)
      ? people.name(task.assignee_id)
      : null;
    const finished = task.confirmed_at
      ? `done ${cardDay(localDateIn(new Date(task.confirmed_at), context.timeZone), context)}`
      : null;
    return item('task', oneLine(task.title), {
      detail:
        [
          people?.name(task.assignee_id),
          finished ??
            (awaitsConfirm(task)
              ? 'marked done'
              : task.stored_status === TaskStatus.IN_PROGRESS
                ? 'started'
                : null),
        ]
          .filter(Boolean)
          .join(', ') || null,
      person,
      date: day,
      days_late: daysLate(day, isPastDue(task), context),
    });
  }
}
