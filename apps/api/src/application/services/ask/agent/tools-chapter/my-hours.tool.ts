import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import type { ServiceEntryStatus } from '#domain/entities/service-entry.entity';
import { ActivityStandingService } from '../../../activity-standing.service';
import { ChapterGoalService } from '../../../chapter-goal.service';
import { ServiceEntryService } from '../../../service-entry.service';
import type {
  AgentReadTool,
  AgentToolContext,
  AgentToolResult,
} from '../agent-tool';
import { durationWords } from '#domain/utils/duration-words';
import {
  count,
  dayArg,
  fitRows,
  found,
  listSourceId,
  liveSource,
  longDay,
  nothing,
  quoted,
} from './chapter-tool-kit';
import {
  GOAL_DAY_NOTE,
  goalLines,
  GOALS_UNREAD_NOTE,
  goalsRead,
} from './goal-lines';
import { serviceDays } from './service-days';
import { studyLines } from './study-lines';

const ENTRIES_LIMIT = 40;

const STATUS_WORDS: Record<ServiceEntryStatus, string> = {
  APPROVED: 'approved',
  PENDING: 'waiting for approval',
  REJECTED: 'not approved',
};

const input = z.object({
  from: dayArg(
    'First day of service to list, YYYY-MM-DD. Empty for about four months back.',
  ),
  to: dayArg('Last day of service to list, YYYY-MM-DD. Empty for today.'),
});
type Args = z.infer<typeof input>;

/**
 * The asker's own hours: the service they logged (`GET /v1/service-entries`
 * as a member reads it), from their standing (`GET /v1/activity/standing`)
 * their semester's service and their study hours against what they owe, and
 * their service goal (`GET /v1/goals/mine`). Study sessions are not listed
 * one by one.
 */
@Injectable()
export class MyHoursAgentTool implements AgentReadTool<Args> {
  readonly name = 'my_hours';
  readonly description =
    "The asking member's own hours: the service they logged in a range of days, each entry with its length and whether it was approved, the totals, their service goal this semester and how far they are from it, and their study time this week and this semester, with the study hours they owe and how many are left.";
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'hours';
  readonly effect = 'read' as const;
  readonly input = input;
  readonly reading = 'Reading your hours';

  constructor(
    private readonly service: ServiceEntryService,
    private readonly standing: ActivityStandingService,
    private readonly goals: ChapterGoalService,
  ) {}

  async run(args: Args, context: AgentToolContext): Promise<AgentToolResult> {
    const { chapterId, userId, now, timeZone } = context;
    const days = serviceDays(args, context);
    const [entries, standing, goals] = await Promise.all([
      // `userId` is the asker's, as the route sets it for anyone who does
      // not approve service.
      this.service.findByChapterFiltered(chapterId, {
        userId,
        startDate: days.from,
        endDate: days.to,
      }),
      // Only the hours part is used, so the points and events parts are
      // switched off instead of being worked out and thrown away.
      this.standing.getStanding(
        chapterId,
        userId,
        { ...context.enabledModules, points: false, events: false },
        { now, timeZone },
      ),
      // Not the standing's own: it serves a failed goals read as no goal.
      goalsRead(this.goals.goalsForUser(chapterId, userId)),
    ]);
    const goal = goals === 'unread' ? null : goals.service;
    const minutesOf = (status: ServiceEntryStatus) =>
      entries
        .filter((entry) => entry.status === status)
        .reduce((sum, entry) => sum + entry.duration_minutes, 0);
    const range = `from ${longDay(days.from, timeZone)} to ${longDay(days.to, timeZone)}`;
    const summary = [
      `Service entries you logged ${range}: ${entries.length}.`,
      `Approved service in that range: ${durationWords(minutesOf('APPROVED'))}.`,
      `Service waiting for approval in that range: ${durationWords(minutesOf('PENDING'))}.`,
    ];
    const { service, study } = standing;
    if (service) {
      summary.push(
        `Your approved service time this semester: ${durationWords(service.approved_minutes)}.`,
        ...goalLines('service', service.approved_minutes, goal),
      );
    }
    if (study) summary.push(...studyLines(study, { now, timeZone }));
    if (entries.length === 0 && !service && !study) {
      return nothing(context, 'This member has no hours in that range.');
    }
    const rows = [...entries]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map(
        (entry) =>
          `${longDay(entry.date, timeZone)}: ${durationWords(entry.duration_minutes)} of service, ${STATUS_WORDS[entry.status]}${entry.description ? `, ${quoted(entry.description)}` : ''}.`,
      );
    const shown = fitRows(summary, rows, ENTRIES_LIMIT);
    const cut = rows.length - shown.length;
    const cutLine =
      cut > 0
        ? `${count(cut, 'earlier entry', 'earlier entries')} not listed here. The totals above include them.`
        : null;
    const notes = [
      days.shortened
        ? 'A read covers at most a year, so the range was shortened.'
        : null,
      cutLine
        ? `Showing the newest ${shown.length} of ${rows.length} entries.`
        : null,
      service && goals === 'unread' ? GOALS_UNREAD_NOTE : null,
      service && goal !== null && service.approved_minutes < goal
        ? GOAL_DAY_NOTE
        : null,
    ].filter(Boolean);
    return found(
      context,
      liveSource({
        id: listSourceId(this.name, args.from, args.to),
        kind: 'points',
        audience: { type: 'asker' },
        title: 'Your hours',
        page: null,
        lines: [...summary, ...shown, ...(cutLine ? [cutLine] : [])],
      }),
      null,
      notes.length > 0 ? notes.join(' ') : null,
    );
  }
}
