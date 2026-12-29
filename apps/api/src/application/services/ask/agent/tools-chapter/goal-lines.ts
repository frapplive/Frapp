import { Logger } from '@nestjs/common';
import { SystemPermissions } from '#domain/constants/permissions';
import type { GoalMetric, GoalSet } from '#domain/entities/chapter-goal.entity';
import { durationWords } from '#domain/utils/duration-words';
import type { ChapterGoalService } from '../../../chapter-goal.service';
import type { RbacService } from '../../../rbac.service';
import type {
  AgentSource,
  AgentToolContext,
  AgentToolResult,
} from '../agent-tool';
import {
  count,
  holds,
  listSourceId,
  liveSource,
  type People,
} from './chapter-tool-kit';
import { roleNames } from './people';

/**
 * How what the chapter asks for is written beside what a member has done,
 * by every tool that shows progress: the points and the approved service
 * asked for this semester.
 */

/**
 * Said beside a goal that isn't reached yet. Frapp stores what is asked for
 * and not a day for it, so "by when" is only ever in what somebody wrote.
 * Said without the search, "I found no due date" was both false and padding.
 */
export const GOAL_DAY_NOTE =
  'Frapp keeps no due day for a goal, so being short of one is not being late. When they ask how far they are or how to get there, first look for the day with search_records and search_messages: if the chapter set one, a record or an announcement says it. Otherwise leave the day out. Never say there is none unless you searched.';

export const GOALS_UNREAD_NOTE =
  'What the chapter asks for could not be read just now, so say that rather than that there is no goal.';

/**
 * A goals read, or 'unread' when it failed: the totals beside it are still
 * worth giving, and the result says the goal is missing.
 */
export async function goalsRead<T>(read: Promise<T>): Promise<T | 'unread'> {
  try {
    return await read;
  } catch (error) {
    new Logger('AskGoals').warn(
      `Ask: goals were not read (${error instanceof Error ? error.name : 'unknown'}); the result says so`,
    );
    return 'unread';
  }
}

/** "50 points", "10 hours": an amount asked for or done, by what it counts. */
function amount(what: GoalMetric, n: number): string {
  return what === 'points' ? count(n, 'point') : durationWords(n);
}

/**
 * One goal this semester and how far off it is, for the asker or for a member
 * by `name`. `done` and `goal` are points, or minutes of approved service.
 * Empty when the member has no goal.
 */
export function goalLines(
  what: GoalMetric,
  done: number,
  goal: number | null,
  name: string | null = null,
): string[] {
  if (goal === null) return [];
  const whose = name === null ? 'Your' : `${name}'s`;
  const left =
    what === 'points'
      ? count(goal - done, 'more point')
      : `${durationWords(goal - done)} more of approved service`;
  return [
    `${whose} ${what} goal this semester: ${what === 'points' ? goal : durationWords(goal)}.`,
    done >= goal
      ? `${name === null ? 'You have reached your' : `${name} has reached that`} ${what} goal.`
      : `${name === null ? 'You need' : `${name} needs`} ${left} to reach ${name === null ? 'your' : 'that'} goal.`,
  ];
}

/** What the chapter asks of everyone, and of each role set apart. */
function chapterGoalLines(
  what: GoalMetric,
  goals: GoalSet,
  roles: ReadonlyMap<string, string>,
): string[] {
  const asked = (target: number | null) =>
    target === null ? 'none' : amount(what, target);
  const apart = goals.roles.flatMap(({ role_id, target }) => {
    const role = roles.get(role_id);
    return role
      ? [`For members holding ${role}, the goal is ${asked(target)}.`]
      : [];
  });
  if (goals.everyone === null && apart.length === 0) return [];
  return [
    `The chapter's ${what} goal this semester, for each member: ${asked(goals.everyone)}.`,
    ...apart,
  ];
}

/** What a chapter-wide result adds about goals: a source, a note, or neither. */
export interface GoalPart {
  source: AgentSource | null;
  note: string | null;
}

export const NO_GOAL_PART: GoalPart = { source: null, note: null };

/**
 * What the chapter asks for this semester, for a result about the whole
 * chapter or about one member of it, as far as the asker may read it in the
 * app: their own goal (`GET /v1/goals/mine`), and only for a
 * `chapter-config:view` holder the chapter's goals and another member's
 * (`GET /v1/goals`).
 *
 * It is a source of its own because fewer people may open it than the result
 * it stands beside. Posting an answer to a channel warns about every source
 * it was handed, so a member's own goal comes only when they are the one asked
 * about: beside the whole chapter it would warn on standings everyone can see.
 */
export async function readGoalPart(
  goals: Pick<ChapterGoalService, 'goalsForUser' | 'getGoals'>,
  rbac: Pick<RbacService, 'findByChapter'>,
  context: AgentToolContext,
  about: {
    what: GoalMetric;
    tool: string;
    /** The members asked about by name; null for the whole chapter. */
    named: readonly string[] | null;
    /** The name as it was typed, which tells this source from another's. */
    typed: string;
    people: People;
    /** What a member has done this semester, read only beside a goal. */
    done: (userId: string) => Promise<number>;
  },
): Promise<GoalPart> {
  const { chapterId, userId } = context;
  const { what, named, people } = about;
  const seesAll = holds(context, SystemPermissions.CHAPTER_CONFIG_VIEW);
  // Of several members a name fits, nobody's progress is worked out.
  const subject =
    named === null ? userId : named.length === 1 ? named[0] : null;
  const theirs = subject === userId || seesAll ? subject : null;
  if (!seesAll && (named === null || theirs === null)) return NO_GOAL_PART;
  const read = await goalsRead(
    (async () => {
      const [goal, chapter, roles] = await Promise.all([
        theirs === null
          ? null
          : goals.goalsForUser(chapterId, theirs).then((asked) => asked[what]),
        seesAll ? goals.getGoals(chapterId) : null,
        seesAll ? rbac.findByChapter(chapterId) : [],
      ]);
      const done =
        theirs === null || goal === null ? 0 : await about.done(theirs);
      return { goal, chapter, roles, done };
    })(),
  );
  if (read === 'unread') return { source: null, note: GOALS_UNREAD_NOTE };
  const { goal, chapter, roles, done } = read;
  const lines = [
    ...(theirs === null
      ? []
      : goalLines(
          what,
          done,
          goal,
          theirs === userId ? null : people.name(theirs),
        )),
    ...(chapter ? chapterGoalLines(what, chapter[what], roleNames(roles)) : []),
  ];
  if (lines.length === 0) return NO_GOAL_PART;
  return {
    source: liveSource({
      id: listSourceId(about.tool, 'goal', about.typed),
      kind: 'points',
      // The chapter's goals, and another member's, are an officer's read.
      ...(seesAll
        ? { permission: SystemPermissions.CHAPTER_CONFIG_VIEW }
        : { audience: { type: 'asker' } }),
      title: what === 'points' ? 'Points goal' : 'Service goal',
      page: null,
      lines,
    }),
    // Asked about one member, the day matters only while they are short.
    note:
      named === null || (goal !== null && done < goal) ? GOAL_DAY_NOTE : null,
  };
}

/** `result` with what the chapter asks for beside it. */
export function withGoals(
  result: AgentToolResult,
  goals: GoalPart,
): AgentToolResult {
  return {
    ...result,
    sources: goals.source ? [...result.sources, goals.source] : result.sources,
    note: [result.note, goals.note].filter(Boolean).join(' ') || null,
  };
}
