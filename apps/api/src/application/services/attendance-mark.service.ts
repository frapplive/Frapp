import { Inject, Injectable } from '@nestjs/common';
import {
  STUDY_MARK_MINUTES_MAX,
  checkInWindowBounds,
  studySessionMinutes,
} from '@repo/validation';
import { ATTENDANCE_REPOSITORY } from '#domain/repositories/attendance.repository.interface';
import type { IAttendanceRepository } from '#domain/repositories/attendance.repository.interface';
import { SystemPermissions } from '#domain/constants/permissions';
import { EVENT_REPOSITORY } from '#domain/repositories/event.repository.interface';
import type { IEventRepository } from '#domain/repositories/event.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { EVENT_EXCUSE_REPOSITORY } from '#domain/repositories/event-excuse.repository.interface';
import type { IEventExcuseRepository } from '#domain/repositories/event-excuse.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type {
  AttendanceMark,
  EventAttendance,
  EventAttendanceStatus,
} from '#domain/entities/event-attendance.entity';
import type { Event } from '#domain/entities/event.entity';
import type {
  EventExcuse,
  EventExcuseStatus,
} from '#domain/entities/event-excuse.entity';
import type { UserDisplayIdentity } from '#domain/entities/user.entity';
import { assertTakesAttendance } from './attendance.service';
import { EventExcuseService } from './event-excuse.service';
import { EventTypeService } from './event-type.service';
import {
  checkInAdmits,
  memberAttendance,
  organizerTakesAttendance,
  visibleEventWithOrganizerRole,
} from './event-role-targeting';
import { RbacService } from './rbac.service';
import { requiredEventMark } from './required-events';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
} from '#domain/errors/domain-error';

/** A member's excuse as the organizer's list shows it. */
interface AttendanceRosterExcuse {
  status: EventExcuseStatus;
  reason: string;
  created_at: string;
  decided_by: string | null;
  decided_by_name: string | null;
  decided_at: string | null;
}

/** One person on Take attendance. */
export interface AttendanceRosterRow {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  /** Whether the event invites them today. False for a mark left from before their roles changed, or from before they left. */
  invited: boolean;
  /** Whether the event holds them to it, by the absence sweep's rule. */
  required: boolean;
  /**
   * PRESENT, LATE or EXCUSED is the mark that stands. ABSENT once check-in
   * has closed with none (or an officer's or the sweep's ABSENT row), and
   * `null` until then, and while their excuse still waits on a decision.
   */
  status: EventAttendanceStatus | null;
  /** Who set the mark, or null for the member's own check-in and no mark. */
  marked_by: string | null;
  marked_by_name: string | null;
  /** When they set it. A mark from before the time was kept shows when its row was made. */
  marked_at: string | null;
  /** When the member checked themselves in, or was ticked while check-in was open. */
  check_in_time: string | null;
  /** The study time the mark gave (#8758), or null when it gave none. */
  study_minutes: number | null;
  excuse: AttendanceRosterExcuse | null;
}

export interface AttendanceRoster {
  event_id: string;
  /** Check-in has closed, so anyone left unmarked now counts as absent. */
  closed: boolean;
  counts: {
    here: number;
    late: number;
    excused: number;
    absent: number;
    not_marked: number;
  };
  /**
   * What Here gives at this event before the host changes it, in minutes, or
   * null when the event's type counts no study hours (#8758).
   */
  study_minutes: number | null;
  rows: AttendanceRosterRow[];
}

type MemberRow = Awaited<
  ReturnType<IMemberRepository['findByChapter']>
>[number];

/**
 * Take attendance (#6449; `spec/behavior/events.md` § Take attendance): the
 * event's organizer goes down the list of everyone it invites and marks each
 * person Here, Late or Excused; a tap on the chosen one clears it, and anyone
 * left unmarked counts as absent once check-in closes.
 *
 * The organizer is whoever holds `events:update`, or whoever made the event
 * (Paul, 2026-11-29; `eventOrganizerRole`), which is why these routes carry
 * no `events:update` at the controller. Here and Late earn the event's points
 * (Paul, 2026-12-02), and attaching points is the officers' call
 * (`events.md` § Event Creation, #3709), so a creator without the permission
 * takes attendance only while the event carries none. At an event whose type
 * counts study hours (#8758) Here and Late also give those, kept on the mark,
 * so it is held to the same rule and whoever manages study hours takes it too.
 * The write that moves
 * the row, the points and the member's excuse together is one database
 * transaction (`set_event_attendance_mark`), so nothing here reads a row and
 * then writes from what it read.
 */
@Injectable()
export class AttendanceMarkService {
  constructor(
    @Inject(ATTENDANCE_REPOSITORY)
    private readonly attendanceRepo: IAttendanceRepository,
    @Inject(EVENT_REPOSITORY)
    private readonly eventRepo: IEventRepository,
    @Inject(MEMBER_REPOSITORY)
    private readonly memberRepo: IMemberRepository,
    @Inject(EVENT_EXCUSE_REPOSITORY)
    private readonly excuseRepo: IEventExcuseRepository,
    @Inject(USER_REPOSITORY)
    private readonly userRepo: IUserRepository,
    private readonly rbac: RbacService,
    private readonly excuses: EventExcuseService,
    private readonly eventTypes: EventTypeService,
  ) {}

  /**
   * The event, for a caller who may take its attendance. An event they can't
   * see is the 404 every event route answers; one they can see but don't
   * organize is a 403; one that takes no attendance is the 409 the other
   * attendance routes give.
   *
   * A creator without `events:update` organizes their event only while it
   * carries no points. A member's own event is stored with none (#3709), so
   * that is every event a member makes; it stops being theirs to take when an
   * officer gives it points, and an officer who made a points event and then
   * left office doesn't keep paying its points out. The one exception keeps
   * every event takeable: with no `events:update` holder in the chapter at
   * all, the creator takes it. The rule is {@link organizerTakesAttendance},
   * which the event read's `can_take_attendance` says too.
   */
  private async organized(
    eventId: string,
    chapterId: string,
    callerId: string,
    modules: Record<string, boolean> | null,
  ): Promise<{
    event: Event;
    officer: boolean;
    /** Whether they decide the event's excuses, and so read them. */
    excuses: boolean;
    studyMinutes: number | null;
    /** Whether their own mark gives them hours: no member gives themselves any. */
    ownHours: boolean;
  }> {
    const found = await this.eventRepo.findById(eventId, chapterId);
    const [{ event, role }, countsStudyHours] = await Promise.all([
      visibleEventWithOrganizerRole(found, chapterId, callerId, {
        rbac: this.rbac,
        memberRepo: this.memberRepo,
      }),
      this.eventTypes.countsStudyHours(
        found?.event_type_id,
        chapterId,
        modules,
      ),
    ]);
    const takes = await organizerTakesAttendance(
      { point_value: event.point_value, counts_study_hours: countsStudyHours },
      { role, userId: callerId },
      chapterId,
      this.rbac,
    );
    if (!takes) {
      throw new NotAllowedError({
        code: 'attendance.organizer_only',
        message:
          event.point_value > 0 && (role || countsStudyHours)
            ? 'This event carries points, so an officer who can edit events takes its attendance.'
            : countsStudyHours
              ? 'This event gives study hours, so an officer who can edit events, or whoever manages study hours, takes its attendance.'
              : 'Only whoever made this event, or an officer who can edit events, takes its attendance.',
      });
    }
    assertTakesAttendance(event);
    return {
      event,
      officer: role === 'officer',
      excuses: role !== null,
      studyMinutes: countsStudyHours ? studySessionMinutes(event) : null,
      ownHours:
        !countsStudyHours ||
        role !== 'creator' ||
        (await this.rbac.memberHasAnyPermission(chapterId, callerId, [
          SystemPermissions.STUDY_HOURS_MANAGE,
        ])),
    };
  }

  private windowOf(event: Event): { opensAt: Date; closesAt: Date } {
    return checkInWindowBounds(
      new Date(event.start_time),
      new Date(event.end_time),
      event.check_in_opens_minutes,
    );
  }

  private async identities(
    ids: Iterable<string | null | undefined>,
  ): Promise<Map<string, UserDisplayIdentity>> {
    const wanted = [...new Set([...ids].filter((id): id is string => !!id))];
    if (wanted.length === 0) return new Map();
    const users = await this.userRepo.findDisplayIdentitiesByIds(wanted);
    return new Map(users.map((user) => [user.id, user]));
  }

  private row(
    event: Event,
    userId: string,
    member: Pick<MemberRow, 'role_ids'> | null,
    alumniRoleId: string | null,
    attendance: EventAttendance | null,
    excuse: EventExcuse | null,
    readsExcuses: boolean,
    names: Map<string, UserDisplayIdentity>,
    now: Date,
  ): AttendanceRosterRow {
    const roleIds = member?.role_ids ?? [];
    const alumnus = alumniRoleId !== null && roleIds.includes(alumniRoleId);
    const who = names.get(userId);
    const markedBy = attendance?.marked_by ?? null;
    return {
      user_id: userId,
      display_name: who?.display_name ?? '',
      avatar_url: who?.avatar_url ?? null,
      invited:
        member !== null && checkInAdmits(event, roleIds, alumnus, userId),
      required:
        member !== null &&
        memberAttendance(event, roleIds, alumniRoleId, userId) === 'required',
      // The rule the standing and the Required list read, so a member's own
      // page and the organizer's list never disagree on one event.
      status: requiredEventMark(
        event,
        attendance ?? undefined,
        now,
        excuse?.status === 'PENDING',
      ).status,
      marked_by: markedBy,
      marked_by_name: markedBy
        ? (names.get(markedBy)?.display_name ?? null)
        : null,
      marked_at: markedBy
        ? (attendance?.marked_at ?? attendance?.created_at ?? null)
        : null,
      check_in_time: attendance?.check_in_time ?? null,
      study_minutes: attendance?.study_minutes ?? null,
      excuse:
        excuse && readsExcuses
          ? {
              status: excuse.status,
              reason: excuse.reason,
              created_at: excuse.created_at,
              decided_by: excuse.decided_by,
              decided_by_name: excuse.decided_by
                ? (names.get(excuse.decided_by)?.display_name ?? null)
                : null,
              decided_at: excuse.decided_at,
            }
          : null,
    };
  }

  /**
   * Everyone the event invites, each with the mark that stands, who set it
   * and when, and their excuse. A member with a row the event no longer
   * invites (their roles changed, or they left) stays on it, so a mark is
   * never hidden from whoever could clear it. By name.
   *
   * Someone here only because they manage study hours neither decides the
   * event's excuses nor reads why anyone sent one, so every `excuse` is null
   * for them, as `excuse_reason` is for an `events:view_attendance` reader.
   */
  async getRoster(
    eventId: string,
    chapterId: string,
    callerId: string,
    modules: Record<string, boolean> | null = null,
  ): Promise<AttendanceRoster> {
    const {
      event,
      studyMinutes,
      excuses: readsExcuses,
    } = await this.organized(eventId, chapterId, callerId, modules);
    const now = new Date();
    const [members, alumniRoleId, attendance, excuses] = await Promise.all([
      this.memberRepo.findByChapter(chapterId),
      this.rbac.getAlumniRoleId(chapterId),
      this.attendanceRepo.findByEvent(eventId),
      this.excuseRepo.findByEvent(chapterId, eventId),
    ]);
    const memberOf = new Map(members.map((m) => [m.user_id, m]));
    const attendanceOf = new Map(attendance.map((a) => [a.user_id, a]));
    const excuseOf = new Map(excuses.map((e) => [e.user_id, e]));

    const listed = new Set<string>(attendanceOf.keys());
    for (const member of members) {
      const alumnus =
        alumniRoleId !== null && member.role_ids.includes(alumniRoleId);
      if (checkInAdmits(event, member.role_ids, alumnus, member.user_id)) {
        listed.add(member.user_id);
      }
    }

    const names = await this.identities([
      ...listed,
      ...attendance.map((a) => a.marked_by),
      ...excuses.map((e) => e.decided_by),
    ]);
    const rows = [...listed]
      .map((userId) =>
        this.row(
          event,
          userId,
          memberOf.get(userId) ?? null,
          alumniRoleId,
          attendanceOf.get(userId) ?? null,
          // An excuse outlives its sender's membership; only a member's asks.
          memberOf.has(userId) ? (excuseOf.get(userId) ?? null) : null,
          readsExcuses,
          names,
          now,
        ),
      )
      .sort(
        (a, b) =>
          a.display_name.localeCompare(b.display_name) ||
          a.user_id.localeCompare(b.user_id),
      );

    const counts = { here: 0, late: 0, excused: 0, absent: 0, not_marked: 0 };
    for (const { status } of rows) {
      if (status === 'PRESENT') counts.here += 1;
      else if (status === 'LATE') counts.late += 1;
      else if (status === 'EXCUSED') counts.excused += 1;
      else if (status === 'ABSENT') counts.absent += 1;
      else counts.not_marked += 1;
    }

    return {
      event_id: eventId,
      closed: now > this.windowOf(event).closesAt,
      counts,
      study_minutes: studyMinutes,
      rows,
    };
  }

  /**
   * Sets one person's mark, or clears it (`status` null), and answers their
   * row as the list now shows it.
   *
   * A mark waits for check-in to open, as the roll call does: before the
   * event the page shows who is expected, and an excuse is approved on the
   * excuse. Setting a mark holds the member to check-in's rules (in the
   * chapter, invited, not an alumnus the event doesn't name); clearing one
   * does not, so a mark on someone who has since left the list can still be
   * taken off. The organizer may mark themselves, since on this screen
   * nobody checks themselves in. Two things stay with `events:update`, as
   * they do for excuses (`events.md` § Excuses): a creator without it
   * doesn't excuse themselves, and doesn't change an ABSENT another person
   * set. Someone here only because they manage study hours gives hours and
   * excuses nobody. A creator left to take their own study event, with nobody
   * else to, is marked Here like anyone and gives themselves no hours.
   *
   * At an event that counts study hours, Here and Late give `studyMinutes`,
   * or the whole session when none are sent. Sent for any other event they
   * are left out rather than refused: the type may have changed under an open
   * list.
   */
  async setMark(
    eventId: string,
    chapterId: string,
    userId: string,
    status: AttendanceMark | null,
    callerId: string,
    studyMinutes?: number,
    modules: Record<string, boolean> | null = null,
  ): Promise<AttendanceRosterRow> {
    const {
      event,
      officer,
      excuses: decidesExcuses,
      studyMinutes: sessionMinutes,
      ownHours,
    } = await this.organized(eventId, chapterId, callerId, modules);
    const now = new Date();
    const { opensAt, closesAt } = this.windowOf(event);
    if (status !== null && now < opensAt) {
      throw new InvalidInputError({
        code: 'attendance.mark.not_open',
        message: 'Attendance opens when check-in does.',
      });
    }
    if (status === 'EXCUSED' && !decidesExcuses) {
      throw new NotAllowedError({
        code: 'attendance.mark.excused_not_yours',
        message:
          'Whoever made this event, or an officer who can edit events, decides who is excused.',
      });
    }
    if (status === 'EXCUSED' && userId === callerId && !officer) {
      throw new NotAllowedError({
        code: 'attendance.mark.own_excused',
        message:
          'An officer who can edit events decides whether you are excused.',
      });
    }

    const [member, alumniRoleId] = await Promise.all([
      this.memberRepo.findByUserAndChapter(userId, chapterId),
      this.rbac.getAlumniRoleId(chapterId),
    ]);
    if (status !== null && !this.admits(event, member, alumniRoleId, userId)) {
      throw new NotAllowedError({
        code: 'attendance.mark.not_invited',
        message: "This member isn't on this event's list.",
      });
    }

    const closed = now > closesAt;
    const write = await this.attendanceRepo.setMarkAtomic({
      eventId,
      userId,
      chapterId,
      status,
      markedBy: callerId,
      pointValue: event.point_value,
      eventName: event.name,
      checkInTime: closed ? null : now.toISOString(),
      // The sweep has passed a closed event and won't come back for a row
      // cleared now, so the clear leaves the ABSENT it would have written
      // for a member the event holds to it.
      absentWhenCleared:
        closed &&
        member !== null &&
        memberAttendance(event, member.role_ids, alumniRoleId, userId) ===
          'required',
      keepOthersAbsent: !officer,
      studyMinutes:
        sessionMinutes === null || (userId === callerId && !ownHours)
          ? null
          : Math.min(studyMinutes ?? sessionMinutes, STUDY_MARK_MINUTES_MAX),
    });
    if (
      status !== null &&
      !write.changed &&
      write.attendance?.status === 'ABSENT'
    ) {
      // Only `keepOthersAbsent` leaves an ABSENT standing under a set.
      throw new ConflictError({
        code: 'attendance.mark.absent_by_officer',
        message:
          'An officer marked this member absent, so an officer who can edit events changes it.',
      });
    }

    const excuse = member
      ? await this.excuseRepo.findByEventAndUser(chapterId, eventId, userId)
      : null;
    if (write.excuse_approved && excuse?.status === 'APPROVED') {
      // Best-effort inside: the mark has landed whatever the push does.
      await this.excuses.notifyDecision(event, chapterId, excuse, false);
    }

    const names = await this.identities([
      userId,
      write.attendance?.marked_by,
      excuse?.decided_by,
    ]);
    return this.row(
      event,
      userId,
      member,
      alumniRoleId,
      write.attendance,
      excuse,
      decidesExcuses,
      names,
      now,
    );
  }

  /**
   * "Mark all here": Here for each listed person who has no mark yet, in one
   * transaction. It only fills in, so a mark another organizer set while the
   * list was open is kept (`already_marked`); a person the event doesn't
   * invite is left out (`not_invited`). Each one marked earns the points, as
   * a single Here does, and the whole session's study time where it counts.
   */
  async markAllHere(
    eventId: string,
    chapterId: string,
    userIds: readonly string[],
    callerId: string,
    modules: Record<string, boolean> | null = null,
  ): Promise<{
    marked: string[];
    already_marked: number;
    not_invited: number;
  }> {
    const { event, studyMinutes, ownHours } = await this.organized(
      eventId,
      chapterId,
      callerId,
      modules,
    );
    const now = new Date();
    const { opensAt, closesAt } = this.windowOf(event);
    if (now < opensAt) {
      throw new InvalidInputError({
        code: 'attendance.mark.not_open',
        message: 'Attendance opens when check-in does.',
      });
    }

    const wanted = [...new Set(userIds)];
    const [members, alumniRoleId] = await Promise.all([
      this.memberRepo.findByChapter(chapterId),
      this.rbac.getAlumniRoleId(chapterId),
    ]);
    const memberOf = new Map(members.map((m) => [m.user_id, m]));
    const invited = wanted.filter((userId) =>
      this.admits(event, memberOf.get(userId) ?? null, alumniRoleId, userId),
    );

    const mark = (ids: string[], minutes: number | null) =>
      this.attendanceRepo.markHereAtomic({
        eventId,
        userIds: ids,
        chapterId,
        markedBy: callerId,
        pointValue: event.point_value,
        eventName: event.name,
        checkInTime: now <= closesAt ? now.toISOString() : null,
        studyMinutes: minutes,
      });
    const marked =
      ownHours || !invited.includes(callerId)
        ? await mark(invited, studyMinutes)
        : [
            ...(await mark(
              invited.filter((userId) => userId !== callerId),
              studyMinutes,
            )),
            ...(await mark([callerId], null)),
          ];

    return {
      marked,
      already_marked: invited.length - marked.length,
      not_invited: wanted.length - invited.length,
    };
  }

  private admits(
    event: Event,
    member: Pick<MemberRow, 'role_ids'> | null,
    alumniRoleId: string | null,
    userId: string,
  ): boolean {
    if (!member) return false;
    const alumnus =
      alumniRoleId !== null && member.role_ids.includes(alumniRoleId);
    return checkInAdmits(event, member.role_ids, alumnus, userId);
  }
}
