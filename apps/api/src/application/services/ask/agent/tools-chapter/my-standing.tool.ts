import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { SystemPermissions } from '#domain/constants/permissions';
import { ActivityStandingService } from '../../../activity-standing.service';
import { ChapterGoalService } from '../../../chapter-goal.service';
import type {
  AgentReadTool,
  AgentToolContext,
  AgentToolResult,
} from '../agent-tool';
import { durationWords } from '#domain/utils/duration-words';
import {
  found,
  listSourceId,
  liveSource,
  nothing,
  percent,
} from './chapter-tool-kit';
import {
  goalLines,
  GOAL_DAY_NOTE,
  GOALS_UNREAD_NOTE,
  goalsRead,
} from './goal-lines';
import { studyLines } from './study-lines';

const input = z.object({});
type Args = z.infer<typeof input>;

/**
 * Where the asker stands with the chapter: `GET /v1/activity/standing`, the
 * numbers behind the ring on their Activity page. How far each one is from
 * its goal is worked out here.
 *
 * The goals are read here (`GET /v1/goals/mine`) and not taken from the
 * standing, which serves a failed goals read as no goal: its page only loses
 * a bar, but this would tell the member they have none.
 */
@Injectable()
export class MyStandingAgentTool implements AgentReadTool<Args> {
  readonly name = 'my_standing';
  readonly description =
    "Where the asking member stands with the chapter, the way their Activity page shows it: points this semester against their goal and their place, required events attended this semester and their attendance rate, service hours against their goal, and study hours against what they owe. Use it for 'am I on track' and 'what do I still need'.";
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  // The route itself is always on; each part answers for its own module.
  readonly module = null;
  readonly effect = 'read' as const;
  readonly input = input;
  readonly reading = 'Reading where you stand';

  constructor(
    private readonly standing: ActivityStandingService,
    private readonly goals: ChapterGoalService,
  ) {}

  async run(_args: Args, context: AgentToolContext): Promise<AgentToolResult> {
    const { chapterId, userId, now, timeZone } = context;
    const [standing, goals] = await Promise.all([
      this.standing.getStanding(chapterId, userId, context.enabledModules, {
        now,
        timeZone,
      }),
      goalsRead(this.goals.goalsForUser(chapterId, userId)),
    ]);
    const lines: string[] = [];
    const { points, required_events: events, service, study } = standing;
    if (points) {
      lines.push(
        `Your points this semester: ${points.total}.`,
        points.rank !== null
          ? `Your place on the points standings: ${points.rank} of ${points.ranked}.`
          : 'You are not on the points standings this semester.',
      );
      if (goals !== 'unread') {
        lines.push(
          ...(goals.points === null
            ? ['You have no points goal this semester.']
            : goalLines('points', points.total, goals.points)),
        );
      }
    }
    if (events) {
      const rate = percent(events.attended, events.required);
      lines.push(
        `Required events so far this semester, leaving out the ones you were excused from: ${events.required}.`,
        `Required events you attended: ${events.attended}.`,
        ...(rate ? [`Your attendance rate at required events: ${rate}.`] : []),
        `Required events you missed: ${events.required - events.attended}.`,
        `Required events you were excused from: ${events.excused}.`,
      );
    }
    if (service) {
      lines.push(
        `Your approved service time this semester: ${durationWords(service.approved_minutes)}.`,
        `Your service time waiting for approval: ${durationWords(service.pending_minutes)}.`,
      );
      if (goals !== 'unread') {
        lines.push(
          ...(goals.service === null
            ? ['You have no service goal this semester.']
            : goalLines('service', service.approved_minutes, goals.service)),
        );
      }
    }
    if (study) lines.push(...studyLines(study, { now, timeZone }));
    const unread =
      standing.unavailable.length > 0
        ? `Part of the standing could not be read just now (${standing.unavailable.join(', ')}), so it is missing here, not zero.`
        : null;
    if (lines.length === 0) {
      return nothing(
        context,
        unread ?? 'This chapter tracks nothing a standing is made of.',
      );
    }
    const behind =
      goals !== 'unread' &&
      ((points && goals.points !== null && points.total < goals.points) ||
        (service &&
          goals.service !== null &&
          service.approved_minutes < goals.service));
    const notes = [
      unread,
      goals === 'unread' && (points || service) ? GOALS_UNREAD_NOTE : null,
      behind ? GOAL_DAY_NOTE : null,
    ].filter(Boolean);
    return found(
      context,
      liveSource({
        id: listSourceId(this.name),
        kind: 'points',
        audience: { type: 'asker' },
        title: 'Your standing',
        page: null,
        lines,
      }),
      null,
      notes.length > 0 ? notes.join(' ') : null,
    );
  }
}
