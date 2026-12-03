import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  MAX_CHECK_IN_OPENS_MINUTES,
  eventTakesAttendance,
} from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import type { Event } from '#domain/entities/event.entity';
import { AttendanceService } from '../../../attendance.service';
import { EventExcuseService } from '../../../event-excuse.service';
import { EventService } from '../../../event.service';
import { memberAttendance } from '../../../event-role-targeting';
import {
  requiredEventMark,
  tallyRequiredEvents,
  type RequiredEventMark,
} from '../../../required-events';
import { MemberService } from '../../../member.service';
import { RbacService } from '../../../rbac.service';
import type {
  AgentReadTool,
  AgentToolContext,
  AgentToolResult,
} from '../agent-tool';
import {
  clockTime,
  count,
  dayArg,
  fitRows,
  found,
  listSourceId,
  liveSource,
  longDay,
  nothing,
  percent,
  quoted,
  readWindow,
  todayLine,
  windowWords,
} from './chapter-tool-kit';
import { ATTENDANCE_WORDS } from './event-lines';

const BACK_DAYS = 120;
const MAX_DAYS = 366;
const EVENTS_LIMIT = 60;

const input = z.object({
  from: dayArg(
    'First day to read, YYYY-MM-DD. Empty for about four months back.',
  ),
  to: dayArg('Last day to read, YYYY-MM-DD. Empty for today.'),
});
type Args = z.infer<typeof input>;

/**
 * What the asker attended: their own calendar (`GET /v1/events`) with their
 * own row for each event (`GET /v1/events/:id/attendance/me`, read for all
 * of them at once), over any window they ask about.
 *
 * Required events are marked by the standing's own rule
 * (`required-events.ts`, #6578): one that takes no attendance or began
 * before they joined isn't counted, and one still open for check-in or
 * waiting on their excuse isn't held against them yet. So over the semester
 * its counts are the standing's. Optional events are those that have ended.
 */
@Injectable()
export class MyAttendanceAgentTool implements AgentReadTool<Args> {
  readonly name = 'my_attendance';
  readonly description =
    "The asking member's own attendance: for each event that has ended in a range of days, whether they were present, late, absent or excused, with how many required events they attended and their attendance rate, counted as their standing counts them. A required event under way or about to start is listed too once it already counts (they checked in or were excused). Defaults to about the last four months.";
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'events';
  readonly effect = 'read' as const;
  readonly input = input;
  readonly reading = 'Reading your attendance';

  constructor(
    private readonly events: EventService,
    private readonly attendance: AttendanceService,
    private readonly members: MemberService,
    private readonly rbac: RbacService,
    private readonly excuses: EventExcuseService,
  ) {}

  async run(args: Args, context: AgentToolContext): Promise<AgentToolResult> {
    const { chapterId, userId, now, timeZone } = context;
    const window = readWindow(args, context, {
      backDays: BACK_DAYS,
      aheadDays: 0,
      maxDays: MAX_DAYS,
    });
    // As the standing does, read as far ahead as a check-in can already be
    // open, so one made before a required event starts counts at once.
    const horizon = new Date(
      now.getTime() + MAX_CHECK_IN_OPENS_MINUTES * 60 * 1000,
    );
    const readUntil =
      window.end.getTime() >= now.getTime() ? horizon : window.end;
    const [calendar, member, alumniRoleId] = await Promise.all([
      this.events.findByChapter(chapterId, userId, {
        endsAfter: window.start.toISOString(),
        startsBefore: readUntil.toISOString(),
      }),
      this.members.findByUserAndChapter(userId, chapterId),
      this.rbac.getAlumniRoleId(chapterId),
    ]);
    const nowIso = now.toISOString();
    const joined = member.created_at ?? null;
    // A required event counts the way the standing counts it: never one
    // nobody can attend (#6098) or one from before they joined.
    const counts = (event: Event) =>
      eventTakesAttendance(event) &&
      (joined === null || event.start_time > joined);
    const invited = calendar
      .map((event) => ({
        event,
        asked: memberAttendance(
          event,
          member.role_ids ?? [],
          alumniRoleId,
          userId,
        ),
      }))
      .filter(({ asked }) => asked !== 'not_invited');
    // Every event in the window that has ended, plus a required one not
    // over yet, listed below only once it already counts: a check-in (or an
    // excuse decided) before it ends counts at once, as on the standing.
    const read = invited
      .filter(
        ({ event, asked }) =>
          event.end_time < nowIso ||
          (asked === 'required' &&
            counts(event) &&
            event.start_time < horizon.toISOString()),
      )
      .sort((a, b) => b.event.start_time.localeCompare(a.event.start_time));
    const notes = window.shortened
      ? [`A read covers at most ${MAX_DAYS} days, so the range was shortened.`]
      : [];
    if (read.length === 0) {
      return nothing(
        context,
        [
          'No event this member was invited to has ended in that range.',
          ...notes,
        ].join(' '),
      );
    }
    const rows = await this.attendance.getMyAttendanceForEvents(
      userId,
      chapterId,
      read.map(({ event }) => event),
    );
    const rowOf = new Map(rows.map((row) => [row.event_id, row]));
    const settled = (status: string | undefined) =>
      status === 'PRESENT' || status === 'LATE' || status === 'EXCUSED';
    const pending = new Set(
      await this.excuses.pendingEventIdsOf(
        chapterId,
        userId,
        read
          .filter(
            ({ event, asked }) =>
              asked === 'required' &&
              counts(event) &&
              !settled(rowOf.get(event.id)?.status),
          )
          .map(({ event }) => event.id),
      ),
    );

    const marks: { status: RequiredEventMark }[] = [];
    let excusedOptional = 0;
    let attendedOptional = 0;
    const lines = read.flatMap(({ event, asked }) => {
      const row = rowOf.get(event.id);
      const ended = event.end_time < nowIso;
      if (asked === 'required' && counts(event)) {
        const { status } = requiredEventMark(
          event,
          row,
          now,
          pending.has(event.id),
        );
        // One not over yet is listed only once it already counts.
        if (!ended && status === null) return [];
        marks.push({ status });
        return [requiredLine(event, status, row, pending.has(event.id), ended)];
      }
      if (!ended) return [];
      const came = row?.status === 'PRESENT' || row?.status === 'LATE';
      // A required event that isn't counted is still not an optional one.
      if (asked !== 'required') {
        if (row?.status === 'EXCUSED') excusedOptional += 1;
        else if (came) attendedOptional += 1;
      }
      const why =
        asked !== 'required'
          ? 'optional'
          : eventTakesAttendance(event)
            ? 'required, from before you joined, so not counted'
            : 'required, but it takes no attendance, so not counted';
      return [
        `${quoted(event.name)} on ${longDay(event.start_time, timeZone)}: ${why}, ${statusWords(row)}.`,
      ];
    });
    if (lines.length === 0) {
      return nothing(
        context,
        [
          'No event this member was invited to has ended in that range.',
          ...notes,
        ].join(' '),
      );
    }
    const tally = tallyRequiredEvents(marks);
    const required = tally.required;
    const attendedRequired = tally.attended;
    const excused = tally.excused + excusedOptional;
    const ended = read.filter(({ event }) => event.end_time < nowIso).length;

    function statusWords(row: (typeof rows)[number] | undefined): string {
      const came = row?.status === 'PRESENT' || row?.status === 'LATE';
      return row
        ? `you were ${ATTENDANCE_WORDS[row.status]}${came && row.check_in_time ? `, checked in at ${clockTime(row.check_in_time, timeZone)}` : ''}`
        : 'nothing was recorded for you';
    }
    function requiredLine(
      event: Event,
      status: RequiredEventMark,
      row: (typeof rows)[number] | undefined,
      excusePending: boolean,
      ended: boolean,
    ): string {
      const head = `${quoted(event.name)} on ${longDay(event.start_time, timeZone)}: required${ended ? '' : ' (not over yet)'}`;
      if (status !== null) {
        return row?.status === status
          ? `${head}, ${statusWords(row)}.`
          : `${head}, you were ${ATTENDANCE_WORDS[status]}.`;
      }
      return excusePending
        ? `${head}, your excuse is waiting on a decision, so it isn't counted yet.`
        : `${head}, check-in is still open, so it isn't counted yet.`;
    }
    const rate = percent(attendedRequired, required);
    const summary = [
      todayLine(context),
      `Events you were invited to that ended ${windowWords(window, timeZone)}: ${ended}.`,
      `Required events, leaving out the ones you were excused from: ${required}.`,
      `Required events you attended (present or late): ${attendedRequired}.`,
      ...(rate ? [`Your attendance rate at required events: ${rate}.`] : []),
      `Events you were excused from: ${excused}.`,
      `Optional events you attended: ${attendedOptional}.`,
    ];
    const shown = fitRows(summary, lines, EVENTS_LIMIT);
    const cut = lines.length - shown.length;
    const cutLine =
      cut > 0
        ? `${count(cut, 'earlier event')} not listed here. The counts above include them.`
        : null;
    if (cutLine)
      notes.push(
        `Showing the newest ${shown.length} of ${lines.length} events.`,
      );
    return found(
      context,
      liveSource({
        id: listSourceId(this.name, args.from, args.to),
        kind: 'events',
        audience: { type: 'asker' },
        title: 'Your attendance',
        page: 'events',
        lines: [...summary, ...shown, ...(cutLine ? [cutLine] : [])],
      }),
      null,
      notes.length > 0 ? notes.join(' ') : null,
    );
  }
}
