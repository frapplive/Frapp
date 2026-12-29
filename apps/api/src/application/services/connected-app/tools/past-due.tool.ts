import { Injectable } from '@nestjs/common';
import { tasksWebHref } from '@repo/validation';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import type { TaskView } from '#domain/entities/task.entity';
import {
  dueDay,
  dueFirst,
  isPastDue,
} from '../../ask/agent/tools-chapter/task-lines';
import { nameInLine, oneLine } from '../../ask/ask-lines';
import { MemberService } from '../../member.service';
import { TaskReadService } from '../../task-read.service';
import { capped, item, type AppAnswer } from '../app-answer';
import type { AppTool, AppToolContext } from '../app-tool';
import { daysLate } from './when';

const input = z.object({});

/** Everyone's overdue tasks, oldest first: `GET /v1/tasks` for an officer. */
@Injectable()
export class PastDueAppTool implements AppTool<z.infer<typeof input>> {
  readonly name = 'past_due_tasks';
  readonly title = "What's past due";
  readonly description =
    "Every task in the chapter that is past its due date, with who it's assigned to and how many days late it is, longest overdue first.";
  readonly permission = SystemPermissions.TASKS_MANAGE;
  readonly module = 'tasks';
  readonly input = input;

  constructor(
    private readonly tasks: TaskReadService,
    private readonly members: MemberService,
  ) {}

  async run(_args: unknown, context: AppToolContext): Promise<AppAnswer> {
    const { chapterId, userId, timeZone } = context;
    const [tasks, roster] = await Promise.all([
      // Unconfirmed only, and with no limit: the list is newest first, so a
      // cut would drop the oldest, which are the ones asked about.
      this.tasks.list(chapterId, userId, true, { confirmed: false }),
      this.members.findRosterByChapter(chapterId),
    ]);
    const names = new Map(
      roster.map((entry) => [entry.user_id, oneLine(entry.display_name)]),
    );
    const late = tasks.filter(isPastDue).sort(dueFirst(timeZone));
    const { shown, more } = capped(late);
    return {
      title: late.length > 0 ? `${late.length} past due` : 'Nothing past due',
      detail: oneLine(context.chapter.name),
      groups:
        shown.length > 0
          ? [
              {
                heading: null,
                items: shown.map((task) => this.row(task, names, context)),
              },
            ]
          : [],
      more,
      note: null,
      open: { label: 'Open tasks', url: tasksWebHref('chapter') },
    };
  }

  private row(
    task: TaskView,
    names: ReadonlyMap<string, string>,
    context: AppToolContext,
  ) {
    const person = names.get(task.assignee_id) || null;
    const day = dueDay(task, context.timeZone);
    return item('task', oneLine(task.title), {
      detail: nameInLine(person) || 'A former member',
      person,
      date: day,
      days_late: daysLate(day, true, context),
    });
  }
}
