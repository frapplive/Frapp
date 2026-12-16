import { EVENT_CALENDAR_ONLY_LABEL } from "./event-timing";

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
   * True when a listed role, or the member's own pick, decided the status;
   * false when the default did. The alumni rule hangs on this: an alumnus is
   * held to a non-targeted event only when a role or their own name is set
   * apart (`spec/behavior/alumni.md`).
   */
  byRole: boolean;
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

/**
 * The roles an event invites, by name ("Exec, Brothers"), or `null` when
 * everyone is invited or no listed role is known. Minutes are read by those
 * the event invited, so this names who can read them (#5562).
 */
export function eventInvitedRoleNames(
  event: EventAttendanceFields,
  roles: readonly { id: string; name: string }[],
  tiers: readonly { id: string; name: string }[] = [],
): string | null {
  if (eventOthersInvited(event)) return null;
  // As picked, so a tier reads "Cabinet" rather than each of its roles.
  const picks = event.attendance_picks;
  const nameOf = attendanceEntryName(roles, tiers);
  const names = [
    ...new Set([
      ...(picks?.required ?? event.required_role_ids ?? []),
      ...(picks?.optional ?? event.optional_role_ids ?? []),
    ]),
  ]
    .map((id) => nameOf(id))
    .filter((name): name is string => !!name);
  return names.length > 0 ? names.join(", ") : null;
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
 * default. `userId` is required so no caller can skip the person lists; pass
 * `null` only where no member is in hand.
 */
export function eventAttendanceFor(
  event: EventAttendanceFields,
  memberRoleIds: readonly string[],
  userId: string | null,
): EventAttendance {
  const own = eventPersonAttendance(event, userId);
  if (own) return { status: own, byRole: true };
  if (holdsAny(event.required_role_ids, memberRoleIds)) {
    return { status: "required", byRole: true };
  }
  if (holdsAny(event.optional_role_ids, memberRoleIds)) {
    return { status: "optional", byRole: true };
  }
  if (holdsAny(event.excluded_role_ids, memberRoleIds)) {
    return { status: "not_invited", byRole: true };
  }
  return { status: eventDefaultAttendance(event), byRole: false };
}

/**
 * Whether anyone is kept out: the event's read gate (list, detail, search,
 * Activity, the calendar feed, pushes) only has work to do when this is true.
 */
export function eventLimitsAudience(event: EventAttendanceFields): boolean {
  return (
    !eventOthersInvited(event) ||
    (event.excluded_role_ids?.length ?? 0) > 0 ||
    (event.excluded_user_ids?.length ?? 0) > 0
  );
}

/** Whether any role is set apart from the default: a list's "By role" badge. */
export function eventSetsRolesApart(event: EventAttendanceFields): boolean {
  return (
    !eventOthersInvited(event) ||
    (event.required_role_ids?.length ?? 0) > 0 ||
    (event.optional_role_ids?.length ?? 0) > 0 ||
    (event.excluded_role_ids?.length ?? 0) > 0 ||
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
    attendance_picks: readPicks(event.attendance_picks),
    calendar_only: event.calendar_only === true,
  };
}

/** Whether anyone at all is required: the auto-absent sweep's filter. */
export function eventRequiresAnyone(event: EventAttendanceFields): boolean {
  return (
    (event.required_role_ids?.length ?? 0) > 0 ||
    (event.required_user_ids?.length ?? 0) > 0 ||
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
    (event.required_user_ids?.length ?? 0) > 0
  );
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
   * Role id, or tier entry ({@link attendanceTierEntry}), to its status. One
   * whose status equals `everyone` is dropped.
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
}

/** A draft's people as the three request lists. */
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
    else if (calendarOnly) continue;
    else if (status === "required") lists.required_user_ids.push(userId);
    else lists.optional_user_ids.push(userId);
  }
  return lists;
}

/** A stored event's people as a draft's (#6304). */
function peopleFromEvent(
  event: EventAttendanceFields,
  calendarOnly: boolean,
): Record<string, EventAttendanceStatus> {
  const people: Record<string, EventAttendanceStatus> = {};
  for (const id of event.excluded_user_ids ?? []) people[id] = "not_invited";
  if (calendarOnly) return people;
  for (const id of event.optional_user_ids ?? []) people[id] = "optional";
  for (const id of event.required_user_ids ?? []) people[id] = "required";
  return people;
}

/** The draft as request fields. Every field is sent, so an edit can clear. */
export function attendanceToWire(
  draft: EventAttendanceDraft,
): EventAttendanceWire {
  if (draft.calendarOnly) {
    // Nobody attends: no default to require, no role Required or Optional
    // (the API refuses one), and Not invited still hides it from a role.
    return {
      is_mandatory: false,
      others_invited: true,
      required_role_ids: [],
      optional_role_ids: [],
      excluded_role_ids: Object.entries(draft.roles)
        .filter(([, status]) => status === "not_invited")
        .map(([roleId]) => roleId),
      ...peopleToWire(draft.people, true),
    };
  }
  const byStatus: Record<EventAttendanceStatus, string[]> = {
    required: [],
    optional: [],
    not_invited: [],
  };
  for (const [roleId, status] of Object.entries(draft.roles)) {
    if (status === draft.everyone) continue;
    byStatus[status].push(roleId);
  }
  return {
    is_mandatory: draft.everyone === "required",
    others_invited: draft.everyone !== "not_invited",
    required_role_ids: byStatus.required,
    optional_role_ids: byStatus.optional,
    excluded_role_ids: byStatus.not_invited,
    ...peopleToWire(draft.people, false),
  };
}

/** A stored event back into an editor's draft. */
export function attendanceFromEvent(
  event: EventAttendanceFields,
): EventAttendanceDraft {
  if (event.calendar_only) {
    const picks = event.attendance_picks;
    const roles: Record<string, EventAttendanceStatus> = {};
    for (const id of picks?.not_invited ?? event.excluded_role_ids ?? []) {
      roles[id] = "not_invited";
    }
    return {
      calendarOnly: true,
      everyone: "optional",
      roles,
      people: peopleFromEvent(event, true),
    };
  }
  const everyone = eventDefaultAttendance(event);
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
  for (const [id, status] of Object.entries(roles)) {
    if (status === everyone) delete roles[id];
  }
  return { everyone, roles, people: peopleFromEvent(event, false) };
}

/**
 * A draft turned On the calendar only (#6098, #6099): nobody attends, so
 * everyone it reaches is `optional` (the invited default) and only Not
 * invited is kept, of roles and of people named one by one.
 */
export function attendanceOnCalendarOnly(
  draft: EventAttendanceDraft,
): EventAttendanceDraft {
  const leftOut = (entries: Record<string, EventAttendanceStatus>) =>
    Object.fromEntries(
      Object.entries(entries).filter(([, status]) => status === "not_invited"),
    );
  return {
    calendarOnly: true,
    everyone: "optional",
    roles: leftOut(draft.roles),
    people: leftOut(draft.people ?? {}),
  };
}

/** A fresh event's rule: everyone invited, nobody required. */
export function emptyAttendanceDraft(): EventAttendanceDraft {
  return { everyone: "optional", roles: {}, people: {} };
}

/**
 * One line for the form's Who's coming row, the picker's summary and an
 * event's detail, naming the roles set apart first and the default last:
 * "Optional for everyone", "Officers required, everyone else optional",
 * "Brothers required, New Members optional, nobody else invited". More than
 * two roles in one answer read "A, B +3". `roleName` resolves an id; an
 * unknown id reads as "a role". People named one by one (#6304) read after
 * the roles in their answer ("Cabinet optional, Alex Kim and Sam Lee
 * required"), by `personName`; an unknown one reads as "a member".
 */
export function describeAttendance(
  draft: EventAttendanceDraft,
  roleName: (roleId: string) => string | undefined,
  personName: (userId: string) => string | undefined = () => undefined,
): string {
  const byName = (a: string, b: string) =>
    a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
  const peopleWith = (status: EventAttendanceStatus) =>
    Object.entries(draft.people ?? {})
      .filter(([, s]) => s === status)
      .map(([id]) => personName(id) ?? "a member")
      .sort(byName);
  if (draft.calendarOnly) {
    const left = [
      ...Object.entries(draft.roles)
        .filter(([, status]) => status === "not_invited")
        .map(([id]) => roleName(id) ?? "a role")
        .sort(byName),
      ...peopleWith("not_invited"),
    ];
    if (left.length === 0) return `${EVENT_CALENDAR_ONLY_LABEL} for everyone`;
    const names =
      left.length <= 2
        ? left.join(" and ")
        : `${left.slice(0, 2).join(", ")} +${left.length - 2}`;
    return `${names} not invited, everyone else ${EVENT_CALENDAR_ONLY_LABEL.toLowerCase()}`;
  }
  const entries = Object.entries(draft.roles).filter(
    ([, status]) => status !== draft.everyone,
  );
  const named = Object.keys(draft.people ?? {}).length > 0;
  if (entries.length === 0 && !named) {
    if (draft.everyone === "not_invited") return "Nobody invited yet";
    return `${EVENT_ATTENDANCE_LABELS[draft.everyone]} for everyone`;
  }
  const list = (items: string[]) =>
    items.length <= 2
      ? items.join(" and ")
      : `${items.slice(0, 2).join(", ")} +${items.length - 2}`;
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
      : `everyone else ${EVENT_ATTENDANCE_LABELS[draft.everyone].toLowerCase()}`,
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

/** The words a picker shows for each answer. */
export const EVENT_ATTENDANCE_ANSWER_LABELS: Record<
  EventAttendanceAnswer,
  string
> = {
  ...EVENT_ATTENDANCE_LABELS,
  calendar_only: EVENT_CALENDAR_ONLY_LABEL,
};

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
  const leftOut = (): Record<string, EventAttendanceStatus> =>
    Object.fromEntries(
      Object.entries(draft.roles).filter(
        ([, status]) => status === "not_invited",
      ),
    );
  if (answer === "calendar_only") {
    // Nobody attends, so a person can only be left out.
    const people = Object.fromEntries(
      Object.entries(draft.people ?? {}).filter(
        ([, status]) => status === "not_invited",
      ),
    );
    return {
      calendarOnly: true,
      everyone: "optional",
      roles: leftOut(),
      people,
    };
  }
  if (draft.calendarOnly) {
    return withEveryone(
      { everyone: "optional", roles: leftOut(), people: draft.people },
      answer,
    );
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
    else delete roles[roleId];
    return { ...draft, roles };
  }
  if (answer === "calendar_only") return draft;
  return withRole(draft, roleId, answer, tierEntry);
}

/** Past this many roles an editor's list gets a search field. */
export const ATTENDANCE_SEARCH_FROM = 8;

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
 * The chapter's Alumni role id from a `GET /v1/roles` payload, or undefined.
 * An alumnus is held to an event only when a role of theirs is set apart
 * (`spec/behavior/alumni.md`), so the editors say so on the Alumni row.
 */
export function alumniRoleIdOf(roles: unknown): string | undefined {
  if (!Array.isArray(roles)) return undefined;
  for (const row of roles) {
    if (
      row &&
      typeof row === "object" &&
      (row as { system_key?: unknown }).system_key === "ALUMNI" &&
      typeof (row as { id?: unknown }).id === "string"
    ) {
      return (row as { id: string }).id;
    }
  }
  return undefined;
}

/** The line under the Alumni row while it follows Everyone else. */
export const ALUMNI_FOLLOWING_NOTE = "Left out unless set here";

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
  return own ?? tier ?? draft.everyone;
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
 * default no longer differs, so it leaves the list.
 */
export function withEveryone(
  draft: EventAttendanceDraft,
  everyone: EventAttendanceStatus,
): EventAttendanceDraft {
  if (draft.calendarOnly) return withEveryoneAnswer(draft, everyone);
  const roles: Record<string, EventAttendanceStatus> = {};
  for (const [id, status] of Object.entries(draft.roles)) {
    if (status !== everyone) roles[id] = status;
  }
  return { everyone, roles, people: draft.people };
}

/**
 * The draft after one row's answer changes. A row whose answer now equals
 * what it would follow anyway (its tier's, when `tierEntry` is set apart,
 * else Everyone else's) leaves the list.
 */
export function withRole(
  draft: EventAttendanceDraft,
  roleId: string,
  status: EventAttendanceStatus | null,
  tierEntry?: string | null,
): EventAttendanceDraft {
  const roles = { ...draft.roles };
  const follows = attendanceFloorOf(draft, tierEntry) ?? draft.everyone;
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
    wire.optional_user_ids.length === 0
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
