import { EVENT_CALENDAR_ONLY_LABEL } from "./event-timing";
import { NO_BASE_ROLE_LABEL } from "./everyone-role";
import {
  leftOutEntries,
  NO_BASE_ROLE_ENTRY,
  type RoleInclusionSource,
} from "./role-inclusion";

/**
 * Who an event is for, per role: `spec/behavior/events.md` § Attendance by role.
 *
 * An event sets one default for the whole chapter ("everyone else") and may
 * name roles that differ from it. Each role is Required, Optional or Not
 * invited; so is the default. The columns that carry it:
 *
 * - `required_role_ids`: roles that must attend.
 * - `optional_role_ids`: roles invited, not required.
 * - `excluded_role_ids`: roles not invited.
 * - `others_invited` + `is_mandatory`: the default for a member who holds none
 *   of those roles. Not invited when `others_invited` is false; otherwise
 *   Required when `is_mandatory`, else Optional.
 *
 * A member who holds several listed roles gets the strongest of them
 * (Required, then Optional, then Not invited), so an officer who is also a new
 * member is still required at an officers-only meeting. A listed role always
 * beats the default.
 *
 * People (#6304): `required_user_ids`, `optional_user_ids` and
 * `excluded_user_ids` name members one by one. A person's own answer beats
 * every role's (Paul, 2026-11-30: "even within roles, maybe you want only a
 * certain set of people to be required"), so Cabinet can be Optional with
 * three of its members Required, and one member of an invited role can be
 * left out.
 *
 * Whoever the chapter's Events switches leave out of what is for everyone
 * (`role-inclusion.ts`, #8816) is on the event like anyone else: the API adds
 * the switched-off roles to `excluded_role_ids` when it makes an event for
 * everyone, and `no_base_role` holds the answer for members with no base role
 * (none of `base_role_ids`), so no check reads the switches again and an event
 * keeps who it was for. `unheld_role_ids` is how an event made before the
 * switches keeps Alumni: they see it, and it holds them to nothing.
 *
 * Every check (who sees the event, who may check in, who the auto-absent sweep
 * marks, who is notified) reads through {@link eventAttendanceFor}, in the API
 * and in the apps, so one rule decides them all.
 */

export const EVENT_ATTENDANCE_STATUSES = [
  "required",
  "optional",
  "not_invited",
] as const;

export type EventAttendanceStatus = (typeof EVENT_ATTENDANCE_STATUSES)[number];

/** The words a picker shows for each status. */
export const EVENT_ATTENDANCE_LABELS: Record<EventAttendanceStatus, string> = {
  required: "Required",
  optional: "Optional",
  not_invited: "Not invited",
};

/** The event fields the rule reads. Older rows may lack the new columns. */
export interface EventAttendanceFields {
  is_mandatory?: boolean | null;
  required_role_ids?: readonly string[] | null;
  optional_role_ids?: readonly string[] | null;
  excluded_role_ids?: readonly string[] | null;
  /** People named one by one (#6304); each beats every role. */
  required_user_ids?: readonly string[] | null;
  optional_user_ids?: readonly string[] | null;
  excluded_user_ids?: readonly string[] | null;
  /** Absent on a row written before the column: read as `true`. */
  others_invited?: boolean | null;
  /**
   * What the event asks of a member holding none of `base_role_ids`
   * (#8816). Null asks what it asks of everyone else.
   */
  no_base_role?: string | null;
  /** The chapter's base roles when `no_base_role` was set. */
  base_role_ids?: readonly string[] | null;
  /**
   * Roles whose holders see an event for everyone but aren't held to it
   * (#8816): Alumni, on events made before the Events switches.
   */
  unheld_role_ids?: readonly string[] | null;
  /** On the calendar only (#6098): read back into the editor's draft. */
  calendar_only?: boolean | null;
  /**
   * What the officer picked, tiers included (Paul, 2026-11-22: "THE MAIN
   * POINT IS TO BE ABLE TO ADD TIERS HERE"), or `null` when the event names
   * no tier. The `*_role_ids` columns are always the effective role ids, so
   * every check reads only them; the editors read this to show a tier row.
   */
  attendance_picks?: EventAttendancePicks | null;
}

/**
 * An event's picks per answer (`events.attendance_picks`), each entry a role
 * id or a tier as {@link attendanceTierEntry} spells it. The database
 * expands them into the `*_role_ids` columns (`events_expand_attendance_picks`):
 * a tier stands for every role in it, now and after a role joins or leaves
 * it, until the event ends.
 */
export interface EventAttendancePicks {
  required: string[];
  optional: string[];
  not_invited: string[];
}

const TIER_ENTRY_PREFIX = "tier:";

/** A tier as an attendance list and a draft key spell it: `tier:<id>`. */
export function attendanceTierEntry(tierId: string): string {
  return `${TIER_ENTRY_PREFIX}${tierId.toLowerCase()}`;
}

/** The tier id an entry names, or `null` for a role id. */
export function attendanceTierIdOf(entry: string): string | null {
  return entry.startsWith(TIER_ENTRY_PREFIX)
    ? entry.slice(TIER_ENTRY_PREFIX.length).toLowerCase()
    : null;
}

/**
 * Request lists as the API stores them: `attendance_picks` holds them as sent
 * when any names a tier (else `null`), and each `*_role_ids` keeps only its
 * role ids, which the database tops up with the tiers' roles.
 */
export function splitAttendancePicks(lists: {
  required_role_ids: readonly string[] | null;
  optional_role_ids: readonly string[] | null;
  excluded_role_ids: readonly string[] | null;
}): {
  attendance_picks: EventAttendancePicks | null;
  required_role_ids: string[] | null;
  optional_role_ids: string[] | null;
  excluded_role_ids: string[] | null;
} {
  // A tier entry is matched against `tier:` plus the lowercase uuid, so one
  // sent in another case is spelled that way rather than matching nothing.
  const entries = (list: readonly string[] | null) => [
    ...new Set(
      (list ?? []).map((entry) => {
        const tierId = attendanceTierIdOf(entry.toLowerCase());
        return tierId === null ? entry : attendanceTierEntry(tierId);
      }),
    ),
  ];
  const picks: EventAttendancePicks = {
    required: entries(lists.required_role_ids),
    optional: entries(lists.optional_role_ids),
    not_invited: entries(lists.excluded_role_ids),
  };
  const namesTier = [
    ...picks.required,
    ...picks.optional,
    ...picks.not_invited,
  ].some((entry) => attendanceTierIdOf(entry) !== null);
  const rolesOf = (
    list: readonly string[] | null,
    entries: string[],
  ): string[] | null => {
    if (list === null) return null;
    const roles = entries.filter((entry) => attendanceTierIdOf(entry) === null);
    return roles.length > 0 || !namesTier ? roles : null;
  };
  return {
    attendance_picks: namesTier ? picks : null,
    required_role_ids: rolesOf(lists.required_role_ids, picks.required),
    optional_role_ids: rolesOf(lists.optional_role_ids, picks.optional),
    excluded_role_ids: rolesOf(lists.excluded_role_ids, picks.not_invited),
  };
}

function readPicks(value: unknown): EventAttendancePicks | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const list = (key: string) =>
    Array.isArray(record[key])
      ? (record[key] as unknown[]).filter(
          (id): id is string => typeof id === "string",
        )
      : [];
  return {
    required: list("required"),
    optional: list("optional"),
    not_invited: list("not_invited"),
  };
}

export interface EventAttendance {
  status: EventAttendanceStatus;
  /**
   * True when a listed role, the member's own pick, or their having no base
   * role decided the status; false when the default did.
   */
  byRole: boolean;
  /**
   * False for a member the event shows but doesn't hold to anything: they
   * can't check in and are never marked absent ({@link
   * EventAttendanceFields.unheld_role_ids}). True for everyone else.
   */
  held: boolean;
}

function isAttendanceStatus(value: unknown): value is EventAttendanceStatus {
  return (EVENT_ATTENDANCE_STATUSES as readonly unknown[]).includes(value);
}

/** What the event asks of members with no base role, or `null` for nothing apart. */
export function eventNoBaseRoleAttendance(
  event: EventAttendanceFields,
): EventAttendanceStatus | null {
  return isAttendanceStatus(event.no_base_role) &&
    (event.base_role_ids?.length ?? 0) > 0
    ? event.no_base_role
    : null;
}

function holdsAny(
  listed: readonly string[] | null | undefined,
  memberRoleIds: readonly string[],
): boolean {
  if (!listed || listed.length === 0) return false;
  return listed.some((roleId) => memberRoleIds.includes(roleId));
}

/**
 * Whether a member holding none of the listed roles is invited. A row with
 * no `others_invited` (`null`: written before the column, or by a client
 * that predates it) reads with the older meaning, where a non-empty
 * `required_role_ids` was the whole audience. Deriving it on read, rather
 * than backfilling once, keeps an older API or client correct for as long
 * as it keeps writing during a deploy.
 */
export function eventOthersInvited(event: EventAttendanceFields): boolean {
  if (typeof event.others_invited === "boolean") return event.others_invited;
  return (event.required_role_ids?.length ?? 0) === 0;
}

/** The default status for a member who holds none of the listed roles. */
export function eventDefaultAttendance(
  event: EventAttendanceFields,
): EventAttendanceStatus {
  if (!eventOthersInvited(event)) return "not_invited";
  return event.is_mandatory ? "required" : "optional";
}

/**
 * The member's own pick (#6304), or `null` when the event names them in no
 * people list. Required beats Optional beats Not invited if a row lists one
 * person twice.
 */
export function eventPersonAttendance(
  event: EventAttendanceFields,
  userId: string | null | undefined,
): EventAttendanceStatus | null {
  if (!userId) return null;
  if (event.required_user_ids?.includes(userId)) return "required";
  if (event.optional_user_ids?.includes(userId)) return "optional";
  if (event.excluded_user_ids?.includes(userId)) return "not_invited";
  return null;
}

/**
 * What `event` asks of the member `userId`, holding `memberRoleIds`: their own
 * pick when the event names them, else the strongest listed role, else the
 * event's answer for members with no base role when they hold none, else the
 * default. `userId` is required so no caller can skip the person lists; pass
 * `null` only where no member is in hand.
 */
export function eventAttendanceFor(
  event: EventAttendanceFields,
  memberRoleIds: readonly string[],
  userId: string | null,
): EventAttendance {
  const own = eventPersonAttendance(event, userId);
  if (own) return { status: own, byRole: true, held: true };
  if (holdsAny(event.required_role_ids, memberRoleIds)) {
    return { status: "required", byRole: true, held: true };
  }
  if (holdsAny(event.optional_role_ids, memberRoleIds)) {
    return { status: "optional", byRole: true, held: true };
  }
  if (holdsAny(event.excluded_role_ids, memberRoleIds)) {
    return { status: "not_invited", byRole: true, held: true };
  }
  const noBaseRole = eventNoBaseRoleAttendance(event);
  if (noBaseRole && !holdsAny(event.base_role_ids, memberRoleIds)) {
    return { status: noBaseRole, byRole: true, held: true };
  }
  const status = eventDefaultAttendance(event);
  if (
    status !== "not_invited" &&
    holdsAny(event.unheld_role_ids, memberRoleIds)
  ) {
    return { status: "optional", byRole: false, held: false };
  }
  return { status, byRole: false, held: true };
}

/**
 * Whether anyone is kept out: the event's read gate (list, detail, search,
 * Activity, the calendar feed, pushes) only has work to do when this is true.
 */
export function eventLimitsAudience(event: EventAttendanceFields): boolean {
  return (
    !eventOthersInvited(event) ||
    (event.excluded_role_ids?.length ?? 0) > 0 ||
    (event.excluded_user_ids?.length ?? 0) > 0 ||
    eventNoBaseRoleAttendance(event) === "not_invited"
  );
}

/**
 * Whether an officer set anyone apart from the default. Whoever the Events
 * switches leave out of every event for everyone isn't: pass `off` (the
 * chapter's {@link attendanceOffEntries}) so an ordinary event reads as one.
 */
export function eventSetsRolesApart(
  event: EventAttendanceFields,
  off: readonly string[] = [],
): boolean {
  const noBaseRole = eventNoBaseRoleAttendance(event);
  return (
    !eventOthersInvited(event) ||
    (event.required_role_ids?.length ?? 0) > 0 ||
    (event.optional_role_ids?.length ?? 0) > 0 ||
    (event.excluded_role_ids ?? []).some((id) => !off.includes(id)) ||
    (noBaseRole !== null && noBaseRole !== "not_invited") ||
    eventNamesPeople(event)
  );
}

/** Whether the event names anyone one by one (#6304). */
export function eventNamesPeople(event: EventAttendanceFields): boolean {
  return (
    (event.required_user_ids?.length ?? 0) > 0 ||
    (event.optional_user_ids?.length ?? 0) > 0 ||
    (event.excluded_user_ids?.length ?? 0) > 0
  );
}

/**
 * The rule's fields off a loosely typed event record (a list row, a Realtime
 * payload), dropping anything malformed. A row from before the columns reads
 * as it did then ({@link eventOthersInvited}).
 */
export function attendanceFieldsOf(
  event: Record<string, unknown>,
): EventAttendanceFields {
  const ids = (value: unknown) =>
    Array.isArray(value)
      ? value.filter((id): id is string => typeof id === "string")
      : null;
  return {
    is_mandatory: event.is_mandatory === true,
    required_role_ids: ids(event.required_role_ids),
    optional_role_ids: ids(event.optional_role_ids),
    excluded_role_ids: ids(event.excluded_role_ids),
    required_user_ids: ids(event.required_user_ids),
    optional_user_ids: ids(event.optional_user_ids),
    excluded_user_ids: ids(event.excluded_user_ids),
    others_invited:
      typeof event.others_invited === "boolean" ? event.others_invited : null,
    no_base_role: isAttendanceStatus(event.no_base_role)
      ? event.no_base_role
      : null,
    base_role_ids: ids(event.base_role_ids),
    unheld_role_ids: ids(event.unheld_role_ids),
    attendance_picks: readPicks(event.attendance_picks),
    calendar_only: event.calendar_only === true,
  };
}

/** Whether anyone at all is required: the auto-absent sweep's filter. */
export function eventRequiresAnyone(event: EventAttendanceFields): boolean {
  return (
    (event.required_role_ids?.length ?? 0) > 0 ||
    (event.required_user_ids?.length ?? 0) > 0 ||
    eventNoBaseRoleAttendance(event) === "required" ||
    (eventOthersInvited(event) && Boolean(event.is_mandatory))
  );
}

/**
 * Whether the event carries what only an `events:update` holder sets
 * (#3709): points, everyone required, or a role or person required. Its
 * creator without that permission then leaves who it reaches alone, and
 * doesn't delete it (Paul, 2026-12-16; `event-edit-access.ts` in the API).
 * `is_mandatory` counts on its own, as the API stores it, even on an event
 * that invites only its roles.
 */
export function eventCarriesOfficerSettings(
  event: EventAttendanceFields & { point_value?: number | null },
): boolean {
  return (
    (event.point_value ?? 0) > 0 ||
    Boolean(event.is_mandatory) ||
    (event.required_role_ids?.length ?? 0) > 0 ||
    (event.required_user_ids?.length ?? 0) > 0 ||
    eventNoBaseRoleAttendance(event) === "required"
  );
}

/**
 * Whom "everyone" leaves out of a new event in this chapter: a draft's
 * {@link EventAttendanceDraft.off}. {@link attendanceToWire} sends
 * {@link NO_BASE_ROLE_ENTRY} as `no_base_role`, never in a role list.
 */
export function attendanceOffEntries(
  roles: readonly RoleInclusionSource[],
): string[] {
  return leftOutEntries(roles, "events");
}

/**
 * An editor's draft of the rule: the default and the roles that differ from
 * it. The apps build it, {@link attendanceToWire} turns it into the columns.
 */
export interface EventAttendanceDraft {
  /**
   * On the calendar only (#6098): everyone it reaches sees it, nobody attends.
   * The whole event's or nothing, so while it is on `everyone` is `optional`
   * (the invited default) and a role can only be left out (`not_invited`).
   * Absent reads as false.
   */
  calendarOnly?: boolean;
  everyone: EventAttendanceStatus;
  /**
   * Whom Everyone doesn't reach here ({@link attendanceOffEntries}, #8816):
   * role ids, and {@link NO_BASE_ROLE_ENTRY}. While everyone is invited each
   * of them has its own entry in `roles`: Not invited until an officer invites
   * it, and kept even when it matches `everyone`, since only the entry says it
   * was invited. On a stored event it is those the event itself sets apart,
   * so one made before the switches keeps who it was for. Absent reads as none.
   */
  off?: readonly string[];
  /**
   * Role id, tier entry ({@link attendanceTierEntry}) or
   * {@link NO_BASE_ROLE_ENTRY} to its status. One whose status equals
   * `everyone` is dropped, unless it is in `off`.
   */
  roles: Record<string, EventAttendanceStatus>;
  /**
   * Members named one by one (#6304), user id to their own answer, which
   * beats every role's. Kept even when it matches what their roles give, since
   * it still holds after their roles change. Absent reads as none.
   */
  people?: Record<string, EventAttendanceStatus>;
}

export interface EventAttendanceWire {
  is_mandatory: boolean;
  others_invited: boolean;
  required_role_ids: string[];
  optional_role_ids: string[];
  excluded_role_ids: string[];
  required_user_ids: string[];
  optional_user_ids: string[];
  excluded_user_ids: string[];
  /**
   * The answer for members with no base role (#8816). Left out where the
   * draft doesn't set them apart: a new event then leaves them out, and a
   * stored one keeps its own answer.
   */
  no_base_role?: EventAttendanceStatus;
}

/** Whether Everyone leaves `entry` out of this draft unless it is invited. */
function isOff(draft: EventAttendanceDraft, entry: string): boolean {
  return draft.off?.includes(entry) === true;
}

/** `roles` with every entry of `off` it doesn't mention left out. */
function withOffLeftOut(
  roles: Record<string, EventAttendanceStatus>,
  off: readonly string[] | undefined,
): Record<string, EventAttendanceStatus> {
  const next = { ...roles };
  for (const entry of off ?? []) next[entry] ??= "not_invited";
  return next;
}

/**
 * A draft's entries once nobody attends (#6098): who is left out, and which
 * of `off` was invited, which only its entry says.
 */
function calendarOnlyRoles(
  draft: EventAttendanceDraft,
): Record<string, EventAttendanceStatus> {
  const roles: Record<string, EventAttendanceStatus> = {};
  for (const [id, status] of Object.entries(draft.roles)) {
    if (status === "not_invited") roles[id] = status;
    else if (isOff(draft, id)) roles[id] = "optional";
  }
  return withOffLeftOut(roles, draft.off);
}

/** The draft's answer for members with no base role, as the request sends it. */
function noBaseRoleToWire(
  draft: EventAttendanceDraft,
): Pick<EventAttendanceWire, "no_base_role"> {
  const status =
    draft.roles[NO_BASE_ROLE_ENTRY] ??
    (isOff(draft, NO_BASE_ROLE_ENTRY) ? "not_invited" : undefined);
  return status ? { no_base_role: status } : {};
}

/**
 * A draft's people as the three request lists. On the calendar only nobody is
 * Required, and Optional shows it to someone Everyone leaves out.
 */
function peopleToWire(
  people: Record<string, EventAttendanceStatus> | undefined,
  calendarOnly: boolean,
): Pick<
  EventAttendanceWire,
  "required_user_ids" | "optional_user_ids" | "excluded_user_ids"
> {
  const lists = {
    required_user_ids: [] as string[],
    optional_user_ids: [] as string[],
    excluded_user_ids: [] as string[],
  };
  for (const [userId, status] of Object.entries(people ?? {})) {
    if (status === "not_invited") lists.excluded_user_ids.push(userId);
    else if (status === "required" && !calendarOnly) {
      lists.required_user_ids.push(userId);
    } else lists.optional_user_ids.push(userId);
  }
  return lists;
}

/** A stored event's people as a draft's (#6304). */
function peopleFromEvent(
  event: EventAttendanceFields,
): Record<string, EventAttendanceStatus> {
  const people: Record<string, EventAttendanceStatus> = {};
  for (const id of event.excluded_user_ids ?? []) people[id] = "not_invited";
  for (const id of event.optional_user_ids ?? []) people[id] = "optional";
  for (const id of event.required_user_ids ?? []) people[id] = "required";
  return people;
}

/** The draft as request fields. Every field is sent, so an edit can clear. */
export function attendanceToWire(
  draft: EventAttendanceDraft,
): EventAttendanceWire {
  const entries = Object.entries(draft.roles).filter(
    ([id]) => id !== NO_BASE_ROLE_ENTRY,
  );
  if (draft.calendarOnly) {
    // Nobody attends: no default to require and no role Required. Not invited
    // still hides it from a role, and Optional shows it to one Everyone
    // leaves out.
    const rolesWith = (wanted: EventAttendanceStatus) =>
      entries.filter(([, status]) => status === wanted).map(([id]) => id);
    return {
      is_mandatory: false,
      others_invited: true,
      required_role_ids: [],
      optional_role_ids: rolesWith("optional").filter((id) => isOff(draft, id)),
      excluded_role_ids: rolesWith("not_invited"),
      ...peopleToWire(draft.people, true),
      ...noBaseRoleToWire(draft),
    };
  }
  const byStatus: Record<EventAttendanceStatus, string[]> = {
    required: [],
    optional: [],
    not_invited: [],
  };
  for (const [roleId, status] of entries) {
    if (status === draft.everyone && !isOff(draft, roleId)) continue;
    byStatus[status].push(roleId);
  }
  return {
    is_mandatory: draft.everyone === "required",
    others_invited: draft.everyone !== "not_invited",
    required_role_ids: byStatus.required,
    optional_role_ids: byStatus.optional,
    excluded_role_ids: byStatus.not_invited,
    ...peopleToWire(draft.people, false),
    ...noBaseRoleToWire(draft),
  };
}

/**
 * A stored event back into an editor's draft. `off` is whom the chapter's
 * Events switches leave out now ({@link attendanceOffEntries}); the draft
 * keeps the ones this event sets apart, or all of them while it isn't for
 * everyone, so inviting everyone again leaves them out.
 */
export function attendanceFromEvent(
  event: EventAttendanceFields,
  off: readonly string[] = [],
): EventAttendanceDraft {
  const everyone = event.calendar_only
    ? "optional"
    : eventDefaultAttendance(event);
  const noBaseRole = eventNoBaseRoleAttendance(event);
  const roles: Record<string, EventAttendanceStatus> = {};
  // The picks, tiers and all, when the event names a tier; the role lists
  // otherwise (they hold every tier's roles, not the tier).
  const picks = event.attendance_picks;
  // Lowest precedence first, so a role listed twice keeps the stronger status.
  for (const id of picks?.not_invited ?? event.excluded_role_ids ?? []) {
    roles[id] = "not_invited";
  }
  for (const id of picks?.optional ?? event.optional_role_ids ?? []) {
    roles[id] = "optional";
  }
  for (const id of picks?.required ?? event.required_role_ids ?? []) {
    roles[id] = "required";
  }
  if (noBaseRole) roles[NO_BASE_ROLE_ENTRY] = noBaseRole;
  const apart = off.filter(
    (entry) => everyone === "not_invited" || roles[entry] !== undefined,
  );
  if (noBaseRole && !apart.includes(NO_BASE_ROLE_ENTRY)) {
    apart.push(NO_BASE_ROLE_ENTRY);
  }
  for (const [id, status] of Object.entries(roles)) {
    if (apart.includes(id)) continue;
    // Nobody attends an event on the calendar only, so a role is left out of
    // it or follows everyone.
    if (event.calendar_only ? status !== "not_invited" : status === everyone) {
      delete roles[id];
    }
  }
  return {
    ...(event.calendar_only ? { calendarOnly: true } : {}),
    everyone,
    ...(apart.length > 0 ? { off: apart } : {}),
    roles,
    people: peopleFromEvent(event),
  };
}

/**
 * A draft turned On the calendar only (#6098, #6099): nobody attends, so
 * everyone it reaches is `optional` (the invited default) and only Not
 * invited is kept, of roles and of people named one by one, beside whoever
 * was invited though Everyone leaves them out. Which people those are the
 * draft can't tell, so where Everyone leaves anyone out each person invited
 * by name stays.
 */
export function attendanceOnCalendarOnly(
  draft: EventAttendanceDraft,
): EventAttendanceDraft {
  return {
    calendarOnly: true,
    everyone: "optional",
    ...(draft.off ? { off: draft.off } : {}),
    roles: calendarOnlyRoles(draft),
    people: Object.fromEntries(
      Object.entries(draft.people ?? {})
        .filter(
          ([, status]) =>
            status === "not_invited" || Boolean(draft.off?.length),
        )
        .map(([id, status]) => [
          id,
          status === "not_invited" ? status : "optional",
        ]),
    ),
  };
}

/**
 * A fresh event's rule: everyone invited, nobody required, and whoever the
 * chapter's Events switches leave out ({@link attendanceOffEntries}) not
 * invited.
 */
export function emptyAttendanceDraft(
  off: readonly string[] = [],
): EventAttendanceDraft {
  return withAttendanceOff(
    { everyone: "optional", roles: {}, people: {} },
    off,
  );
}

/**
 * A new event's draft once the chapter's roles are known, or change while it
 * is open: whoever Everyone leaves out is Not invited, and an answer an
 * officer already gave stays.
 */
export function withAttendanceOff(
  draft: EventAttendanceDraft,
  off: readonly string[],
): EventAttendanceDraft {
  const roles: Record<string, EventAttendanceStatus> = {};
  for (const [id, status] of Object.entries(draft.roles)) {
    // Left out only by a switch that is on again: back to following Everyone.
    if (
      isOff(draft, id) &&
      !off.includes(id) &&
      (status === "not_invited" || status === draft.everyone)
    ) {
      continue;
    }
    roles[id] = status;
  }
  return {
    ...draft,
    off: off.length > 0 ? off : undefined,
    roles:
      draft.everyone === "not_invited" ? roles : withOffLeftOut(roles, off),
  };
}

/**
 * The draft with only what was chosen: whoever Everyone leaves out anyway is
 * dropped, and `off` keeps only the roles invited though it does, whose entry
 * may match `everyone`. A proposed event carries this one, so the form that
 * opens it leaves out whom the switches say then ({@link withAttendanceOff}),
 * and an app from before them (#8816) never reads an entry that isn't a role.
 */
export function attendanceSetApart(
  draft: EventAttendanceDraft,
): EventAttendanceDraft {
  const roles = Object.fromEntries(
    Object.entries(draft.roles).filter(
      ([id, status]) =>
        id !== NO_BASE_ROLE_ENTRY &&
        !(isOff(draft, id) && status === "not_invited"),
    ),
  );
  const invited = (draft.off ?? []).filter((id) => roles[id] !== undefined);
  return {
    ...draft,
    off: invited.length > 0 ? invited : undefined,
    roles,
  };
}

/** Members with no base role, inside a sentence. */
const NO_BASE_ROLE_WHO = "members with no base role";

/**
 * One line for the form's Who's coming row, the picker's summary and an
 * event's detail, naming the roles set apart first and the default last:
 * "Optional for everyone", "Officers required, everyone else optional",
 * "Brothers required, New Members optional, nobody else invited". More than
 * two roles in one answer read "A, B +3". `roleName` resolves an id; an
 * unknown id reads as "a role". People named one by one (#6304) read after
 * the roles in their answer ("Cabinet optional, Alex Kim and Sam Lee
 * required"), by `personName`; an unknown one reads as "a member".
 *
 * Whoever the Events switches leave out of every event isn't named: "everyone"
 * already says it. One of them invited is: "Optional for everyone and Alumni",
 * "Officers required, everyone else and Alumni optional".
 */
export function describeAttendance(
  draft: EventAttendanceDraft,
  roleNameOf: (roleId: string) => string | undefined,
  personName: (userId: string) => string | undefined = () => undefined,
): string {
  const roleName = (id: string) =>
    id === NO_BASE_ROLE_ENTRY ? NO_BASE_ROLE_WHO : roleNameOf(id);
  const invitesEveryone = draft.everyone !== "not_invited";
  const leftOutByDefault = (id: string, status: EventAttendanceStatus) =>
    invitesEveryone && status === "not_invited" && isOff(draft, id);
  const byName = (a: string, b: string) =>
    a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
  const peopleWith = (status: EventAttendanceStatus) =>
    Object.entries(draft.people ?? {})
      .filter(([, s]) => s === status)
      .map(([id]) => personName(id) ?? "a member")
      .sort(byName);
  const list = (items: string[]) =>
    items.length <= 2
      ? items.join(" and ")
      : `${items.slice(0, 2).join(", ")} +${items.length - 2}`;
  // `everyone`, and who was invited beside them on the same terms. On the
  // calendar only there is one set of terms, so people are said here too.
  const and = (everyone: string) =>
    list([
      everyone,
      ...Object.entries(draft.roles)
        .filter(([id, status]) => status === draft.everyone && isOff(draft, id))
        .map(([id]) => roleName(id) ?? "a role")
        .sort(byName),
      ...(draft.calendarOnly ? peopleWith("optional") : []),
    ]);
  if (draft.calendarOnly) {
    const left = [
      ...Object.entries(draft.roles)
        .filter(
          ([id, status]) =>
            status === "not_invited" && !leftOutByDefault(id, status),
        )
        .map(([id]) => roleName(id) ?? "a role")
        .sort(byName),
      ...peopleWith("not_invited"),
    ];
    if (left.length === 0) {
      return `${EVENT_CALENDAR_ONLY_LABEL} for ${and("everyone")}`;
    }
    return `${list(left)} not invited, ${and("everyone else")} ${EVENT_CALENDAR_ONLY_LABEL.toLowerCase()}`;
  }
  const entries = Object.entries(draft.roles).filter(
    ([id, status]) =>
      status !== draft.everyone && !leftOutByDefault(id, status),
  );
  const named = Object.keys(draft.people ?? {}).length > 0;
  if (entries.length === 0 && !named) {
    if (draft.everyone === "not_invited") return "Nobody invited yet";
    return `${EVENT_ATTENDANCE_LABELS[draft.everyone]} for ${and("everyone")}`;
  }
  const parts: string[] = [];
  for (const status of EVENT_ATTENDANCE_STATUSES) {
    const names = [
      ...entries
        .filter(([, s]) => s === status)
        .map(([id]) => roleName(id) ?? "a role")
        .sort(byName),
      ...peopleWith(status),
    ];
    if (names.length > 0) {
      parts.push(
        `${list(names)} ${EVENT_ATTENDANCE_LABELS[status].toLowerCase()}`,
      );
    }
  }
  parts.push(
    draft.everyone === "not_invited"
      ? "nobody else invited"
      : `${and("everyone else")} ${EVENT_ATTENDANCE_LABELS[draft.everyone].toLowerCase()}`,
  );
  return parts.join(", ");
}

// The editors' moves, shared so web and mobile set a rule the same way.

/**
 * A row's answer in the Who's coming picker: the three statuses, plus On the
 * calendar only (#6098), which is the whole event's rather than one role's.
 * The picker offers it on Everyone else; while it is held, each role row
 * offers only On the calendar only (it follows Everyone else) or Not invited,
 * because nobody can be Required or Optional at an event nobody attends.
 */
export type EventAttendanceAnswer = EventAttendanceStatus | "calendar_only";

/** Every answer, in the picker's order. */
export const EVENT_ATTENDANCE_ANSWERS = [
  "required",
  "optional",
  "calendar_only",
  "not_invited",
] as const satisfies readonly EventAttendanceAnswer[];

/** Everyone else's answer under a draft. */
export function everyoneAnswer(
  draft: EventAttendanceDraft,
): EventAttendanceAnswer {
  return draft.calendarOnly ? "calendar_only" : draft.everyone;
}

/** A role row's answer under a draft ({@link attendanceOfRole}, plus calendar only). */
export function roleAnswer(
  draft: EventAttendanceDraft,
  roleId: string,
  tierEntry?: string | null,
): EventAttendanceAnswer {
  if (draft.calendarOnly) {
    return draft.roles[roleId] === "not_invited" ||
      (tierEntry && draft.roles[tierEntry] === "not_invited")
      ? "not_invited"
      : "calendar_only";
  }
  return attendanceOfRole(draft, roleId, tierEntry);
}

/**
 * The answers a row offers. Everyone else adds On the calendar only beside
 * the three statuses unless `calendarOnlyAllowed` is false (one meeting of a
 * series, which can't change it alone). While the draft is calendar-only, a
 * role row offers On the calendar only and Not invited.
 */
export function attendanceAnswerChoices(
  draft: EventAttendanceDraft,
  row: { kind: "everyone" } | { kind: "role"; current: EventAttendanceAnswer },
  options: {
    allowRequired: boolean;
    calendarOnlyAllowed: boolean;
    floor?: EventAttendanceStatus;
  },
): EventAttendanceAnswer[] {
  if (row.kind === "role" && draft.calendarOnly) {
    // A role can't be let off a tier that is left out: with nobody attending
    // there is no Optional list to raise it onto.
    return options.floor === "not_invited"
      ? ["not_invited"]
      : ["calendar_only", "not_invited"];
  }
  const current = row.kind === "everyone" ? everyoneAnswer(draft) : row.current;
  const statuses = attendanceChoices(
    current === "calendar_only" ? "optional" : current,
    options.allowRequired,
    row.kind === "role" ? options.floor : undefined,
  );
  if (
    row.kind === "role" ||
    !(options.calendarOnlyAllowed || draft.calendarOnly)
  ) {
    return statuses;
  }
  return EVENT_ATTENDANCE_ANSWERS.filter(
    (answer) =>
      answer === "calendar_only" ||
      (statuses as readonly string[]).includes(answer),
  );
}

/**
 * The draft after Everyone else's answer changes. On the calendar only keeps
 * only the roles left out; leaving it starts from everyone optional with
 * those roles still left out.
 */
export function withEveryoneAnswer(
  draft: EventAttendanceDraft,
  answer: EventAttendanceAnswer,
): EventAttendanceDraft {
  if (answer === "calendar_only") return attendanceOnCalendarOnly(draft);
  if (draft.calendarOnly) {
    return withEveryone({ ...draft, calendarOnly: undefined }, answer);
  }
  return withEveryone(draft, answer);
}

/** The draft after one role row's answer changes ({@link withRole}, plus calendar only). */
export function withRoleAnswer(
  draft: EventAttendanceDraft,
  roleId: string,
  answer: EventAttendanceAnswer,
  tierEntry?: string | null,
): EventAttendanceDraft {
  if (draft.calendarOnly) {
    const roles = { ...draft.roles };
    if (answer === "not_invited") roles[roleId] = "not_invited";
    else if (isOff(draft, roleId)) roles[roleId] = "optional";
    else delete roles[roleId];
    return { ...draft, roles };
  }
  if (answer === "calendar_only") return draft;
  return withRole(draft, roleId, answer, tierEntry);
}

/**
 * The answers a row offers. `allowRequired` false drops Required, for a
 * member who may make events but not require attendance, except on a row
 * already set to Required, which keeps it so its answer stays visible.
 */
export function attendanceChoices(
  current: EventAttendanceStatus,
  allowRequired: boolean,
  floor?: EventAttendanceStatus,
): EventAttendanceStatus[] {
  return EVENT_ATTENDANCE_STATUSES.filter(
    (status) =>
      (allowRequired || status !== "required" || current === "required") &&
      (!floor || STRENGTH[status] >= STRENGTH[floor]),
  );
}

const STRENGTH: Record<EventAttendanceStatus, number> = {
  required: 2,
  optional: 1,
  not_invited: 0,
};

/**
 * The weakest answer a role row may take: its tier's, when the tier is set
 * apart. A member gets the strongest answer of everything they hold, and the
 * database lists the role under its tier's answer too, so a role can be
 * raised above its tier but never let off it; the editors offer only the
 * answers at or above it.
 */
export function attendanceFloorOf(
  draft: EventAttendanceDraft,
  tierEntry?: string | null,
): EventAttendanceStatus | undefined {
  return tierEntry ? draft.roles[tierEntry] : undefined;
}

/**
 * A row's answer under a draft: its own when set apart, else its tier's when
 * `tierEntry` (the role's tier, {@link attendanceTierEntry}) is set apart,
 * else the default. A member gets the strongest answer of all they hold, so a
 * role that follows its tier answers as the tier does.
 */
export function attendanceOfRole(
  draft: EventAttendanceDraft,
  roleId: string,
  tierEntry?: string | null,
): EventAttendanceStatus {
  const own = draft.roles[roleId];
  const tier = attendanceFloorOf(draft, tierEntry);
  if (own && tier) return STRENGTH[own] >= STRENGTH[tier] ? own : tier;
  return own ?? tier ?? followedBy(draft, roleId);
}

/** What a role with no answer of its own follows: Everyone, or being left out. */
function followedBy(
  draft: EventAttendanceDraft,
  roleId: string,
): EventAttendanceStatus {
  return isOff(draft, roleId) ? "not_invited" : draft.everyone;
}

/**
 * The name for a draft key: a role's, or a tier's for a tier entry. Feeds
 * {@link describeAttendance}, so "Cabinet required, nobody else invited"
 * reads the same on every surface.
 */
export function attendanceEntryName(
  roles: readonly { id: string; name: string }[],
  tiers: readonly { id: string; name: string }[],
): (entry: string) => string | undefined {
  const roleNames = new Map(roles.map((role) => [role.id, role.name]));
  const tierNames = new Map(
    tiers.map((tier) => [tier.id.toLowerCase(), tier.name]),
  );
  return (entry) => {
    if (entry === NO_BASE_ROLE_ENTRY) return NO_BASE_ROLE_LABEL;
    const tierId = attendanceTierIdOf(entry);
    return tierId === null ? roleNames.get(entry) : tierNames.get(tierId);
  };
}

/**
 * The picker's rows, one per role: the roles set apart when it opened
 * (`pinned`) first, then the rest, each part by name, matching every typed
 * word of `query`. The order is taken once per visit, so a row never jumps
 * while the officer sets it. An id in `pinned` that no longer names a role (a
 * role deleted since) keeps a row, named by `missingName`, so it can be reset.
 */
export function attendanceRows<
  T extends { id: string; name: string; hidden?: boolean },
>(
  options: readonly T[],
  pinned: readonly string[],
  query: string,
  missingName: string,
): { id: string; name: string }[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (name: string) =>
    words.every((word) => name.toLowerCase().includes(word));
  const byName = (a: { name: string }, b: { name: string }) =>
    a.name.localeCompare(b.name, undefined, {
      sensitivity: "base",
      numeric: true,
    });
  const known = new Map(options.map((role) => [role.id, role]));
  const pinnedSet = new Set(pinned);
  const top = pinned
    .map((id) => ({ id, name: known.get(id)?.name ?? missingName }))
    .sort(byName);
  // A `hidden` role (the chapter's Everyone role, #4191) is offered only
  // where the event already sets it apart: "Everyone else" is its row.
  const rest = options
    .filter((role) => !pinnedSet.has(role.id) && !role.hidden)
    .map((role) => ({ id: role.id, name: role.name }))
    .sort(byName);
  return [...top, ...rest].filter((row) => matches(row.name));
}

/**
 * The draft after the default changes. A role whose status now equals the
 * default no longer differs, so it leaves the list. Whoever Everyone leaves
 * out keeps an answer of their own while everyone is invited, and only an
 * invitation while nobody else is.
 */
export function withEveryone(
  draft: EventAttendanceDraft,
  everyone: EventAttendanceStatus,
): EventAttendanceDraft {
  if (draft.calendarOnly) return withEveryoneAnswer(draft, everyone);
  const roles: Record<string, EventAttendanceStatus> = {};
  for (const [id, status] of Object.entries(draft.roles)) {
    if (status !== everyone || (isOff(draft, id) && status !== "not_invited")) {
      roles[id] = status;
    }
  }
  return {
    ...draft,
    everyone,
    roles:
      everyone === "not_invited" ? roles : withOffLeftOut(roles, draft.off),
  };
}

/**
 * The draft after one row's answer changes. A row whose answer now equals
 * what it would follow anyway (its tier's, when `tierEntry` is set apart,
 * else Everyone else's) leaves the list. One Everyone leaves out keeps its
 * entry, and `null` leaves it out again.
 */
export function withRole(
  draft: EventAttendanceDraft,
  roleId: string,
  status: EventAttendanceStatus | null,
  tierEntry?: string | null,
): EventAttendanceDraft {
  const roles = { ...draft.roles };
  if (isOff(draft, roleId) && draft.everyone !== "not_invited") {
    roles[roleId] = status ?? "not_invited";
    return { ...draft, roles };
  }
  const follows =
    attendanceFloorOf(draft, tierEntry) ?? followedBy(draft, roleId);
  if (status === null || status === follows) delete roles[roleId];
  else roles[roleId] = status;
  return { ...draft, roles };
}

/**
 * The draft after one person's answer changes (#6304); `null` takes them off
 * the list, so they follow their roles again. On the calendar only a person
 * can only be left out.
 */
export function withPerson(
  draft: EventAttendanceDraft,
  userId: string,
  status: EventAttendanceStatus | null,
): EventAttendanceDraft {
  const people = { ...(draft.people ?? {}) };
  if (status === null || (draft.calendarOnly && status !== "not_invited")) {
    delete people[userId];
  } else {
    people[userId] = status;
  }
  return { ...draft, people };
}

/** The answers a person's row offers (#6304), as {@link attendanceChoices}. */
export function personAnswerChoices(
  draft: EventAttendanceDraft,
  current: EventAttendanceStatus,
  allowRequired: boolean,
): EventAttendanceStatus[] {
  if (draft.calendarOnly) return ["not_invited"];
  return attendanceChoices(current, allowRequired);
}

/** Whether a draft's rule invites nobody at all: both editors refuse it. */
export function attendanceInvitesNobody(wire: EventAttendanceWire): boolean {
  return (
    !wire.others_invited &&
    wire.required_role_ids.length === 0 &&
    wire.optional_role_ids.length === 0 &&
    wire.required_user_ids.length === 0 &&
    wire.optional_user_ids.length === 0 &&
    (wire.no_base_role ?? "not_invited") === "not_invited"
  );
}

/**
 * `others_invited` for a create body, or `undefined` when a row stored
 * without it would read the same ({@link eventOthersInvited}). Leaving it
 * out keeps a plain event creatable against an API that predates the field
 * (a mobile update can reach phones before the API deploys). An update
 * always sends it, since the stored row may hold an explicit value.
 */
export function othersInvitedForCreate(
  wire: EventAttendanceWire,
): boolean | undefined {
  const derived = wire.required_role_ids.length === 0;
  return wire.others_invited === derived ? undefined : wire.others_invited;
}

/**
 * The people lists for a create body (#6304), only those that name someone,
 * so a plain event still creates against an API that predates the fields.
 */
export function peopleForCreate(
  wire: EventAttendanceWire,
): Partial<
  Pick<
    EventAttendanceWire,
    "required_user_ids" | "optional_user_ids" | "excluded_user_ids"
  >
> {
  const body: Partial<
    Pick<
      EventAttendanceWire,
      "required_user_ids" | "optional_user_ids" | "excluded_user_ids"
    >
  > = {};
  if (wire.required_user_ids.length > 0) {
    body.required_user_ids = wire.required_user_ids;
  }
  if (wire.optional_user_ids.length > 0) {
    body.optional_user_ids = wire.optional_user_ids;
  }
  if (wire.excluded_user_ids.length > 0) {
    body.excluded_user_ids = wire.excluded_user_ids;
  }
  return body;
}
