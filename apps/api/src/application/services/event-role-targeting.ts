import { NotFoundException } from '@nestjs/common';
import {
  eventAttendanceFor,
  eventLimitsAudience,
  type EventAttendance,
  type EventAttendanceFields,
  type EventAttendanceStatus,
  eventTakesAttendance,
  type EventTimingFields,
} from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';

/**
 * `spec/behavior/events.md` § Attendance by role. The API's one door to the
 * rule in `@repo/validation` (`event-attendance.ts`): who an event is for,
 * read the same way by the read gate (list, detail, search, Activity, the
 * calendar feed),
 * check-in, the auto-absent sweep and the pushes, so a change to the rule
 * can't land at one call site and miss another.
 */
export function attendanceFor(
  event: EventAttendanceFields,
  memberRoleIds: readonly string[],
  userId: string | null,
): EventAttendance {
  return eventAttendanceFor(event, memberRoleIds, userId);
}

/**
 * Whether the member `userId`, holding `memberRoleIds`, is invited to (may
 * see) `event`: their own pick when the event names them (#6304), else
 * their roles'.
 */
export function isInvited(
  event: EventAttendanceFields,
  memberRoleIds: readonly string[],
  userId: string | null,
): boolean {
  return attendanceFor(event, memberRoleIds, userId).status !== 'not_invited';
}

/**
 * Whether check-in admits a member (`AttendanceService.checkIn`, which says
 * which step refused): the event invites them, and an alumnus only through a
 * role the event names (`spec/behavior/alumni.md`). Activity reads it for the
 * caller's own rows and for the count of who can check in (#4792); `checkIn`
 * keeps its steps apart because each refusal is logged with its own reason.
 */
export function checkInAdmits(
  event: EventAttendanceFields & EventTimingFields,
  memberRoleIds: readonly string[],
  isAlumni: boolean,
  userId: string | null,
): boolean {
  // An event that takes no attendance admits nobody (#6098).
  if (!eventTakesAttendance(event)) return false;
  const { status, byRole } = attendanceFor(event, memberRoleIds, userId);
  return status !== 'not_invited' && (!isAlumni || byRole);
}

/**
 * What an event asks of one member, as the attendance sweep holds them to it:
 * `attendanceFor`, except that an alumnus required only by the event's default
 * (not by a role that names them) is optional, because the sweep never marks
 * them absent (`AttendanceService`, `spec/behavior/alumni.md`). The push names
 * this answer ("Required"), so it never calls an event required that the sweep
 * would not hold the member to.
 */
export function memberAttendance(
  event: EventAttendanceFields,
  memberRoleIds: readonly string[],
  alumniRoleId: string | null,
  userId: string | null,
): EventAttendanceStatus {
  const { status, byRole } = attendanceFor(event, memberRoleIds, userId);
  if (
    status === 'required' &&
    !byRole &&
    alumniRoleId &&
    memberRoleIds.includes(alumniRoleId)
  ) {
    return 'optional';
  }
  return status;
}

/** A member as the read gate needs them, already resolved. */
export interface EventViewer {
  permissions: ReadonlySet<string>;
  role_ids: readonly string[];
  /** `users.id`, for an event that names people one by one (#6304). */
  user_id: string | null;
}

/**
 * The read gate for a member whose permissions and roles are already in
 * hand, with no lookups: the one statement of the rule. An event that invites
 * everyone is visible to every member; one that leaves anyone out, to a
 * holder of `events:update` (or the wildcard) and to the members it invites.
 * Every read path answers through it: {@link isEventVisibleTo} for one event,
 * {@link filterVisibleEvents} for a list, and a caller checking many members
 * at once (`EventService.visibleToAll`) directly.
 */
export function isEventVisibleWith(
  event: EventAttendanceFields,
  viewer: EventViewer,
): boolean {
  if (!eventLimitsAudience(event)) return true;
  if (
    viewer.permissions.has('*') ||
    viewer.permissions.has(SystemPermissions.EVENTS_UPDATE)
  ) {
    return true;
  }
  return isInvited(event, viewer.role_ids, viewer.user_id);
}

/** What resolving a viewer reads: the caller's own RBAC service and member repository. */
export interface EventViewerLookups {
  rbac: {
    memberHasAnyPermission(
      chapterId: string,
      userId: string,
      permissions: string[],
    ): Promise<boolean>;
  };
  memberRepo: {
    findByUserAndChapter(
      userId: string,
      chapterId: string,
    ): Promise<{ role_ids: string[] } | null>;
  };
}

const NO_PERMISSIONS: ReadonlySet<string> = new Set();
const MANAGES_EVENTS: ReadonlySet<string> = new Set([
  SystemPermissions.EVENTS_UPDATE,
]);

/**
 * `userId` as {@link isEventVisibleWith} reads them, or `null` for someone who
 * is not a member and holds no `events:update`. `memberHasAnyPermission`
 * counts the wildcard, so its yes stands for both; the member row is read
 * only when it says no.
 */
async function resolveEventViewer(
  chapterId: string,
  userId: string,
  lookups: EventViewerLookups,
): Promise<EventViewer | null> {
  if (
    await lookups.rbac.memberHasAnyPermission(chapterId, userId, [
      SystemPermissions.EVENTS_UPDATE,
    ])
  ) {
    return { permissions: MANAGES_EVENTS, role_ids: [], user_id: userId };
  }
  const member = await lookups.memberRepo.findByUserAndChapter(
    userId,
    chapterId,
  );
  return member
    ? {
        permissions: NO_PERMISSIONS,
        role_ids: member.role_ids,
        user_id: userId,
      }
    : null;
}

/**
 * Whether `userId` may see `event` through the read routes
 * (`spec/behavior/events.md` § Attendance by role), by
 * {@link isEventVisibleWith}. A caller that can't see an event gets the same
 * 404 a nonexistent id does, so no response confirms a role-targeted event
 * exists. Someone who is not a member of the chapter sees no event that
 * limits its audience. No lookups when the event invites everyone.
 */
export async function isEventVisibleTo(
  event: EventAttendanceFields,
  chapterId: string,
  userId: string,
  lookups: EventViewerLookups,
): Promise<boolean> {
  if (!eventLimitsAudience(event)) return true;
  const viewer = await resolveEventViewer(chapterId, userId, lookups);
  return !!viewer && isEventVisibleWith(event, viewer);
}

/**
 * The event's creator, while they can act for it: still a member of its
 * chapter, and able to see the event ({@link isEventVisibleTo}). A creator
 * who lost `events:update` and isn't invited to their own role-limited event
 * would get the 404 every event route answers, so they act for nothing.
 */
export async function actingCreatorOf(
  event: EventAttendanceFields & { created_by: string | null },
  chapterId: string,
  lookups: EventViewerLookups,
): Promise<string | null> {
  const creator = event.created_by;
  if (!creator) return null;
  const member = await lookups.memberRepo.findByUserAndChapter(
    creator,
    chapterId,
  );
  if (!member) return null;
  return (await isEventVisibleTo(event, chapterId, creator, lookups))
    ? creator
    : null;
}

/** How a member stands as an organizer of an event. */
export type EventOrganizerRole = 'officer' | 'creator' | null;

/**
 * The one statement of who organizes an event, for a viewer already
 * resolved: an `'officer'` holds `events:update` (any event's), a
 * `'creator'` made this one and is still a member who can see it, and `null`
 * is neither.
 */
function organizerRoleWith(
  event: EventAttendanceFields & { created_by: string | null },
  viewer: EventViewer | null,
  userId: string,
): EventOrganizerRole {
  if (!viewer) return null;
  if (viewer.permissions.has(SystemPermissions.EVENTS_UPDATE)) return 'officer';
  return event.created_by === userId && isEventVisibleWith(event, viewer)
    ? 'creator'
    : null;
}

/**
 * How `userId` stands as an organizer of `event` (Paul, 2026-11-29: "whoever
 * created the event, or has the permission"). One rule for who decides an
 * event's excuses and who takes its attendance, so the two can't drift. The
 * creator's half is {@link actingCreatorOf}'s rule, read from one resolved
 * viewer.
 */
export async function eventOrganizerRole(
  event: EventAttendanceFields & { created_by: string | null },
  chapterId: string,
  userId: string,
  lookups: EventViewerLookups,
): Promise<EventOrganizerRole> {
  return organizerRoleWith(
    event,
    await resolveEventViewer(chapterId, userId, lookups),
    userId,
  );
}

/**
 * {@link visibleEventOrNotFound} and {@link eventOrganizerRole} from one read
 * of the caller: the event when they may see it (else the 404), with how they
 * stand as its organizer. For a route answered on every tap down a list,
 * where asking each separately would resolve the caller's permissions twice.
 */
export async function visibleEventWithOrganizerRole<
  E extends EventAttendanceFields & { created_by: string | null },
>(
  event: E | null,
  chapterId: string,
  userId: string,
  lookups: EventViewerLookups,
): Promise<{ event: E; role: EventOrganizerRole }> {
  if (!event) throw new NotFoundException('Event not found');
  const viewer = await resolveEventViewer(chapterId, userId, lookups);
  const visible = viewer
    ? isEventVisibleWith(event, viewer)
    : !eventLimitsAudience(event);
  if (!visible) throw new NotFoundException('Event not found');
  return { event, role: organizerRoleWith(event, viewer, userId) };
}

/**
 * `event` when `userId` may see it (`isEventVisibleTo`), else the same
 * `Event not found` 404 a missing event (`null`) gets.
 */
export async function visibleEventOrNotFound<E extends EventAttendanceFields>(
  event: E | null,
  chapterId: string,
  userId: string,
  lookups: EventViewerLookups,
): Promise<E> {
  if (!event || !(await isEventVisibleTo(event, chapterId, userId, lookups))) {
    throw new NotFoundException('Event not found');
  }
  return event;
}

/**
 * `events` narrowed to those `userId` may see, by {@link isEventVisibleTo}'s
 * rule: the list, the creator's list, Activity and search. The permission and
 * member row are read once for the whole list, and not at all when no event
 * limits its audience. A caller with no member row sees only the events that
 * don't limit their audience, as the single-event read answers them (#7681).
 */
export async function filterVisibleEvents<E extends EventAttendanceFields>(
  events: E[],
  chapterId: string,
  userId: string,
  lookups: EventViewerLookups,
): Promise<E[]> {
  if (!events.some(eventLimitsAudience)) return events;
  const viewer = await resolveEventViewer(chapterId, userId, lookups);
  return events.filter((event) =>
    viewer ? isEventVisibleWith(event, viewer) : !eventLimitsAudience(event),
  );
}

/**
 * Whether a member standing as `role` takes `event`'s attendance (#6449,
 * `spec/behavior/events.md` § Take attendance). An officer takes any event's.
 * A creator without `events:update` takes theirs only while it carries no
 * points, because Here and Late earn the event's points (Paul, 2026-12-02) and
 * attaching points is the officers' call (#3709), unless nobody in the chapter
 * holds `events:update` at all: an event is never left with nobody able to
 * take it (Paul, 2026-12-02). The chapter's holders are read only for a
 * creator on a points event.
 *
 * An event whose type counts study hours (#8758) is held to the same rule,
 * points or none, because the mark is what proves an hour: a member who could
 * make a session and mark themselves would be giving themselves hours. Whoever
 * manages study hours takes any of them they can see that carries no points:
 * managing hours is not the officers' say over points. So a creator is left to
 * take one only where nobody holds either permission, and even then their own
 * mark gives no hours (`AttendanceMarkService`).
 *
 * The one statement of the rule: `AttendanceMarkService` refuses by it, and
 * the event read's `can_take_attendance` says it, so the button and the
 * route can't disagree.
 */
export async function organizerTakesAttendance(
  event: { point_value: number; counts_study_hours: boolean },
  organizer: { role: EventOrganizerRole; userId: string },
  chapterId: string,
  rbac: Pick<EventViewerLookups['rbac'], 'memberHasAnyPermission'> & {
    findUserIdsWithAnyPermissions(
      chapterId: string,
      requirements: readonly (readonly string[])[],
    ): Promise<string[]>;
  },
): Promise<boolean> {
  if (organizer.role === 'officer') return true;
  const hoursOnly = event.counts_study_hours && event.point_value === 0;
  if (
    hoursOnly &&
    (await rbac.memberHasAnyPermission(chapterId, organizer.userId, [
      SystemPermissions.STUDY_HOURS_MANAGE,
    ]))
  ) {
    return true;
  }
  if (organizer.role !== 'creator') return false;
  if (event.point_value === 0 && !event.counts_study_hours) return true;
  const holders = await rbac.findUserIdsWithAnyPermissions(chapterId, [
    [SystemPermissions.EVENTS_UPDATE],
    ...(hoursOnly ? [[SystemPermissions.STUDY_HOURS_MANAGE]] : []),
  ]);
  return holders.length === 0;
}
