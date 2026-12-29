import { Injectable } from '@nestjs/common';
import { isModuleEnabled } from '@repo/validation';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import type { Event } from '#domain/entities/event.entity';
import type { TaskView } from '#domain/entities/task.entity';
import { zonedTimeToUtc } from '#domain/utils/zoned-time';
import {
  DAY_MS,
  clockTime,
} from '../../ask/agent/tools-chapter/chapter-tool-kit';
import {
  awaitsConfirm,
  dueDay,
  dueFirst,
  isPastDue,
} from '../../ask/agent/tools-chapter/task-lines';
import { oneLine } from '../../ask/ask-lines';
import { memberAttendance } from '../../event-role-targeting';
import { EventService } from '../../event.service';
import { TaskReadService } from '../../task-read.service';
import {
  capped,
  daysBetween,
  item,
  type AppAnswer,
  type AppAnswerItem,
} from '../app-answer';
import { CALENDAR_HREF } from '../app-links';
import type { AppTool, AppToolContext } from '../app-tool';
import { daysLate, eventDay, eventLine, today } from './when';

/** Today and the six days after it. */
const WEEK_DAYS = 7;
/** How far ahead a quiet week looks for what comes next. */
const NEXT_DAYS = 60;

const input = z.object({});

/**
 * The member's own week: the events that invite them (`GET /v1/events`) and
 * their own open tasks (`GET /v1/tasks?scope=mine_open`), late ones first.
 */
@Injectable()
export class YourWeekAppTool implements AppTool<z.infer<typeof input>> {
  readonly name = 'your_week';
  readonly title = 'Your week';
  readonly description =
    "What the person asking has for their chapter this week: the events they're invited to and their own open tasks, late ones first. Use it for questions like what do I have this week, what's next, or what am I late on.";
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = null;
  readonly input = input;

  constructor(
    private readonly events: EventService,
    private readonly tasks: TaskReadService,
  ) {}

  async run(_args: unknown, context: AppToolContext): Promise<AppAnswer> {
    const { chapterId, userId, chapter } = context;
    const modules = chapter.enabled_modules ?? null;
    const [events, tasks] = await Promise.all([
      isModuleEnabled(modules, 'events')
        ? this.events.findByChapter(chapterId, userId, {
            endsAfter: context.now.toISOString(),
            startsBefore: new Date(
              context.now.getTime() + NEXT_DAYS * DAY_MS,
            ).toISOString(),
          })
        : [],
      isModuleEnabled(modules, 'tasks')
        ? this.tasks.listOwnOpen(chapterId, userId)
        : [],
    ]);

    const mine = events
      .filter((event) => this.asked(event, context) !== 'not_invited')
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
    const inWeek = (day: string) =>
      daysBetween(today(context), day) < WEEK_DAYS;
    const open = tasks
      .filter((task) => !awaitsConfirm(task))
      .sort(dueFirst(context.timeZone));
    const late = open.filter(isPastDue);
    const due = open.filter((task) => {
      const day = dueDay(task, context.timeZone);
      return !isPastDue(task) && day !== null && inWeek(day);
    });
    const undated = open.filter(
      (task) => dueDay(task, context.timeZone) === null,
    ).length;

    const rows = [
      ...late.map((task) => this.taskItem(task, context)),
      ...[
        ...mine
          .filter((event) => inWeek(eventDay(event, context)))
          .map((event) => ({
            at: Date.parse(event.start_time),
            row: this.eventItem(event, context),
          })),
        ...due.map((task) => ({
          at: this.dueAt(task, context),
          row: this.taskItem(task, context),
        })),
      ]
        .sort(
          (a, b) =>
            (a.row.date ?? '').localeCompare(b.row.date ?? '') || a.at - b.at,
        )
        .map(({ row }) => row),
    ];
    const next = mine.find((event) => !inWeek(eventDay(event, context)));
    const quiet = rows.length === 0;
    const { shown, more } = capped(
      quiet && next ? [this.eventItem(next, context)] : rows,
    );
    return {
      title: quiet ? 'Nothing this week' : 'This week',
      detail: oneLine(chapter.name),
      groups: shown.length > 0 ? [{ heading: null, items: shown }] : [],
      more,
      note:
        [
          quiet && next ? 'The one listed comes after this week.' : null,
          undated > 0
            ? `They also have ${undated} open ${undated === 1 ? 'task' : 'tasks'} with no due date.`
            : null,
        ]
          .filter(Boolean)
          .join(' ') || null,
      open: { label: 'Open in Frapp', url: CALENDAR_HREF },
    };
  }

  private asked(event: Event, context: AppToolContext) {
    return memberAttendance(event, context.member.role_ids, context.userId);
  }

  private eventItem(event: Event, context: AppToolContext): AppAnswerItem {
    // Nobody is required at an event on the calendar only (#6098).
    const required =
      !event.calendar_only && this.asked(event, context) === 'required';
    return item('event', oneLine(event.name), {
      date: eventDay(event, context),
      detail: eventLine(event, context, required),
    });
  }

  private taskItem(task: TaskView, context: AppToolContext): AppAnswerItem {
    const day = dueDay(task, context.timeZone);
    return item('task', oneLine(task.title), {
      date: day,
      detail: task.due_at
        ? `Task, due ${clockTime(task.due_at, context.timeZone)}`
        : 'Task',
      days_late: daysLate(day, isPastDue(task), context),
    });
  }

  /** A task with no time is due by the end of its day, after that day's events. */
  private dueAt(task: TaskView, context: AppToolContext): number {
    if (task.due_at) return Date.parse(task.due_at);
    const day = dueDay(task, context.timeZone);
    const end = day && zonedTimeToUtc(day, '23:59', context.timeZone);
    return end ? end.getTime() : Infinity;
  }
}
