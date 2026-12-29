import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { tierPositionsOf } from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import { semesterFirstDay } from '../../../activity-standing.service';
import { ChapterGoalService } from '../../../chapter-goal.service';
import { MemberService } from '../../../member.service';
import { PointsService } from '../../../points.service';
import { RbacService } from '../../../rbac.service';
import { RoleTierService } from '../../../role-tier.service';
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
  holds,
  listSourceId,
  liveSource,
  longDay,
  matchedNote,
  matchMembers,
  NO_SUCH_MEMBER_NOTE,
  nothing,
  People,
  withNicknames,
  wordsArg,
} from './chapter-tool-kit';
import { readGoalPart, withGoals } from './goal-lines';
import { whoCan } from './people';
import { serviceDays } from './service-days';

const BACK_DAYS = 30;
const MEMBERS_LIMIT = 250;
/** The waiting entries one read lists; the count above them is whole. */
const WAITING_LIMIT = 40;

const input = z.object({
  from: dayArg(
    'First day of service to count, YYYY-MM-DD. Empty for thirty days back.',
  ),
  to: dayArg('Last day of service to count, YYYY-MM-DD. Empty for today.'),
  member: wordsArg(
    "Only this member's service, by name. Empty for the whole chapter.",
  ),
});
type Args = z.infer<typeof input>;

/**
 * The chapter's approved service in a range of days: `GET
 * /v1/service-entries/leaderboard`, which every member sees, set beside the
 * roster (`GET /v1/members`) so the members with none are named too.
 *
 * A member who approves service (`service:approve`) is also shown the
 * approval queue they see in the app (`GET /v1/service-entries?status=
 * PENDING`, the read behind Activity's queue): who logged what and is
 * waiting on them. What a member wrote
 * about the service, and their proof, stay on that page.
 *
 * Anyone else is told which roles approve service, which `GET /v1/roles`
 * shows every member, so "who do I ask" has an answer.
 */
@Injectable()
export class ServiceHoursAgentTool implements AgentReadTool<Args> {
  readonly name = 'service_hours';
  readonly description =
    "Approved service hours across the chapter in a range of days: each member's total, the chapter's total, and which active members have none. Use it for who has or has not logged service. Can give one member's hours alone, by name. For a member who approves service it also lists the entries waiting for their approval, whatever the day, the longest waiting first; for anyone else it says which roles approve service. The asking member's own service goal is in my_hours. Defaults to the last thirty days.";
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'hours';
  readonly effect = 'read' as const;
  readonly input = input;
  readonly reading = 'Reading service hours';

  constructor(
    private readonly service: ServiceEntryService,
    private readonly members: MemberService,
    private readonly rbac: RbacService,
    private readonly goals: ChapterGoalService,
    private readonly points: PointsService,
    private readonly tiers: RoleTierService,
  ) {}

  async run(args: Args, context: AgentToolContext): Promise<AgentToolResult> {
    const { chapterId, timeZone } = context;
    const days = serviceDays(args, context, BACK_DAYS);
    // The queue only for a member who works it: nobody else can read
    // another member's unapproved entry in the app either.
    const approves = holds(context, SystemPermissions.SERVICE_APPROVE);
    const [board, everyone, pending, approvers, roster] = await Promise.all([
      this.service.leaderboard(chapterId, {
        startDate: days.from,
        endDate: days.to,
      }),
      this.members.findProfilesByChapter(chapterId),
      approves
        ? this.service.findByChapterFiltered(chapterId, { status: 'PENDING' })
        : Promise.resolve([]),
      approves ? null : this.approverLine(chapterId),
      args.member ? this.members.findRosterByChapter(chapterId) : [],
    ]);
    if (everyone.length === 0) {
      return nothing(context, 'The chapter has no members to count.');
    }
    const people = new People(everyone);
    const named = args.member
      ? matchMembers(withNicknames(everyone, roster), args.member)
      : null;
    if (named && named.matches.length === 0) {
      return nothing(context, NO_SUCH_MEMBER_NOTE);
    }
    const profiles = named ? named.matches : everyone;
    const wanted = new Set(profiles.map((profile) => profile.user_id));
    const isWanted = (id: string) => (named ? wanted.has(id) : true);
    const logged = board.filter(
      (row) => people.has(row.user_id) && isWanted(row.user_id),
    );
    const withService = new Set(logged.map((row) => row.user_id));
    // An alumni member is not expected to log service, so they are not
    // named as having none.
    const none = profiles
      .filter(
        // One asked about by name is answered for, alumni or not.
        (profile) =>
          (named || !profile.is_alumni) && !withService.has(profile.user_id),
      )
      .sort((a, b) => a.display_name.localeCompare(b.display_name));
    // The queue as Activity shows it (`ActivityService.readHoursApprovals`):
    // oldest sent first, without the approver's own entry, which is not
    // theirs to approve, and with an entry from someone who has since left,
    // which still is.
    const waiting = pending
      .filter(
        (entry) => entry.user_id !== context.userId && isWanted(entry.user_id),
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    /** Members whose only service in the range is still waiting. */
    const waitingInRange = new Map<string, number>();
    for (const entry of pending) {
      if (entry.date < days.from || entry.date > days.to) continue;
      waitingInRange.set(
        entry.user_id,
        (waitingInRange.get(entry.user_id) ?? 0) + 1,
      );
    }
    const nothingLogged = none.filter(
      (profile) => !waitingInRange.has(profile.user_id),
    );
    const total = logged.reduce((sum, row) => sum + row.total_minutes, 0);
    const active = profiles.filter((profile) => !profile.is_alumni).length;
    const summary = [
      `Approved service from ${longDay(days.from, timeZone)} to ${longDay(days.to, timeZone)}.`,
      ...(named
        ? []
        : [
            `Members with approved service in that range: ${logged.length}.`,
            `Active members with none in that range: ${none.length} of ${active}.`,
            `The chapter's approved service in that range: ${durationWords(total)}.`,
          ]),
      ...(approves && !named
        ? [
            `Active members with nothing logged in that range, approved or waiting: ${nothingLogged.length} of ${active}.`,
          ]
        : []),
      ...(approves
        ? [
            // "Your", since the approver's own entry isn't among them.
            `Entries${named ? ' of theirs' : ''} waiting for your approval: ${waiting.length}, ${durationWords(waiting.reduce((sum, entry) => sum + entry.duration_minutes, 0))} in all.`,
          ]
        : []),
      ...(approvers ? [approvers] : []),
    ];
    const waitingRows = waiting
      .slice(0, WAITING_LIMIT)
      .map(
        (entry) =>
          `Waiting for approval: ${people.name(entry.user_id)}, ${durationWords(entry.duration_minutes)} on ${longDay(entry.date, timeZone)}.`,
      );
    const rows = [
      ...[...logged]
        .sort((a, b) => b.total_minutes - a.total_minutes)
        .map(
          (row) =>
            `${people.name(row.user_id)}: ${durationWords(row.total_minutes)} across ${count(row.entry_count, 'entry', 'entries')}.`,
        ),
      ...none.map((profile) => {
        const held = waitingInRange.get(profile.user_id);
        return held
          ? `${people.name(profile.user_id)}: no approved service in that range; ${count(held, 'entry', 'entries')} waiting for approval.`
          : `${people.name(profile.user_id)}: no approved service in that range.`;
      }),
    ];
    const shown = fitRows([...summary, ...waitingRows], rows, MEMBERS_LIMIT);
    const cut = rows.length - shown.length;
    const cutLine =
      cut > 0
        ? `${count(cut, 'more member')} not listed here. The counts above include them.`
        : null;
    const goals = await readGoalPart(this.goals, this.rbac, context, {
      what: 'service',
      tool: this.name,
      named: named?.matches.map((member) => member.user_id) ?? null,
      typed: args.member,
      people,
      done: (id) => this.approvedThisSemester(chapterId, id),
    });
    const notes = [
      named ? matchedNote(named, people) : null,
      approves
        ? 'Totals count only approved service. Entries waiting for approval are listed apart, and a member with one has logged service.'
        : 'Only approved service is counted; an entry still waiting for approval is not.',
      waiting.length > waitingRows.length
        ? `Showing the ${waitingRows.length} oldest of ${waiting.length} waiting entries.`
        : null,
      args.from
        ? null
        : 'No first day was given, so this is only thirty days. If they named a time, such as this month, read again with from and to.',
      days.shortened
        ? 'A read covers at most a year, so the range was shortened.'
        : null,
      cutLine ? `Showing ${shown.length} of ${rows.length} members.` : null,
    ].filter(Boolean);
    return withGoals(
      found(
        context,
        liveSource({
          id: listSourceId(this.name, args.from, args.to, args.member),
          kind: 'points',
          title: 'Service hours',
          page: null,
          // Who is waiting, and on what, is the approver's own queue.
          ...(waiting.length > 0
            ? { permission: SystemPermissions.SERVICE_APPROVE }
            : {}),
          lines: [
            ...summary,
            ...waitingRows,
            ...shown,
            ...(cutLine ? [cutLine] : []),
          ],
        }),
        people,
        notes.join(' '),
      ),
      goals,
    );
  }

  /**
   * Which roles approve service, by name, or null when that can't be read or
   * no role does. It only helps the answer along, so it never fails the read.
   */
  private async approverLine(chapterId: string): Promise<string | null> {
    const [roles, tiers] = await Promise.all([
      this.rbac.findByChapter(chapterId).catch(() => []),
      this.tiers.list(chapterId).catch(() => []),
    ]);
    const who = whoCan(
      { permission: SystemPermissions.SERVICE_APPROVE },
      roles,
      tierPositionsOf(tiers),
    );
    return who
      ? `Service is approved by members who hold one of these roles: ${who}.`
      : null;
  }

  /** A member's approved service this semester, as their goal counts it. */
  private async approvedThisSemester(
    chapterId: string,
    userId: string,
  ): Promise<number> {
    const startDate = semesterFirstDay(
      await this.points.getActiveSemesterSince(chapterId),
    );
    const board = await this.service.leaderboard(chapterId, {
      ...(startDate ? { startDate } : {}),
    });
    return board.find((row) => row.user_id === userId)?.total_minutes ?? 0;
  }
}
