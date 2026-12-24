import { useMemo } from "react";
import {
  attendanceOffEntries,
  attendanceTierEntry,
  attendanceTierIdOf,
  needsBaseRole,
  NO_BASE_ROLE_ENTRY,
  type EventAttendanceDraft,
} from "@repo/validation";
import { parseChapterRoles, type ChapterRole } from "./chapter-roles";
import { useMembers } from "./use-members";
import { useRoles } from "./use-roles";

/**
 * Whom Everyone leaves out of a new event here, and how many each line of an
 * event's Who reaches (#8816), on web and the phone alike.
 */

/** A member as the counts read one. */
export interface EventWhoMember {
  user_id?: string | null;
  role_ids?: readonly string[] | null;
}

/** One line of Not invited: a role, a tier or No base role, and how many. */
export interface EventWhoLine {
  id: string;
  /** How many members it is, or `null` when the roster can't be read. */
  count: number | null;
  /** The role's colour, or `null` for none. */
  color: ChapterRole["color"];
}

export interface EventWhoReach {
  /** Whom Everyone reaches, less everyone it leaves out: "Everyone 49". */
  everyone: number | null;
  /** How many a role, tier or `NO_BASE_ROLE_ENTRY` is, or `null`. */
  countOf: (id: string) => number | null;
  /** `ids` as Not invited lists them, in the chapter's order. */
  lines: (ids: readonly string[]) => EventWhoLine[];
}

/**
 * Whom the chapter's Events switches leave out (`attendanceOffEntries`), or
 * `null` while its roles are out, which is not the same as nobody.
 */
export function chapterEventsOff(rolesData: unknown): string[] | null {
  return Array.isArray(rolesData)
    ? attendanceOffEntries(parseChapterRoles(rolesData))
    : null;
}

export function useChapterEventsOff(
  options: { enabled?: boolean } = {},
): string[] | null {
  const { data } = useRoles({ enabled: options.enabled ?? true });
  return useMemo(() => chapterEventsOff(data), [data]);
}

/**
 * The counts behind a draft's Who, from the reads (pure, for the specs).
 * `members` is `null` while they load, and `failed` once they can't be read:
 * Not invited then lists its roles without counts rather than going missing.
 */
export function eventWhoReach(
  attendance: EventAttendanceDraft,
  rolesData: unknown,
  members: readonly EventWhoMember[] | null,
  failed = false,
): EventWhoReach {
  const roles = Array.isArray(rolesData) ? parseChapterRoles(rolesData) : null;
  const people = members?.filter((member) => member.user_id) ?? null;
  const named = [
    ...new Set([...(attendance.off ?? []), ...Object.keys(attendance.roles)]),
  ];
  const holdsRole = (entry: string, held: readonly string[]): boolean => {
    if (entry === NO_BASE_ROLE_ENTRY || !roles) return false;
    if (attendanceTierIdOf(entry) === null) return held.includes(entry);
    return roles.some(
      (role) =>
        role.tier_id !== null &&
        attendanceTierEntry(role.tier_id) === entry &&
        held.includes(role.id),
    );
  };
  const is = (entry: string, member: EventWhoMember): boolean => {
    const held = member.role_ids ?? [];
    if (entry !== NO_BASE_ROLE_ENTRY) return holdsRole(entry, held);
    // A role the event names answers for its holder first, so inviting
    // members with no base role doesn't reach one it leaves out.
    return (
      roles !== null &&
      needsBaseRole(roles, held) &&
      !named.some((other) => holdsRole(other, held))
    );
  };
  const countOf = (entry: string) =>
    roles && people
      ? people.filter((member) => is(entry, member)).length
      : null;
  /**
   * Of those, whoever the event doesn't invite by name; all of them once it
   * invites the role, as its line in Who counts.
   */
  const lineCount = (entry: string) => {
    const invited = attendance.roles[entry] ?? "not_invited";
    if (invited !== "not_invited") return countOf(entry);
    return roles && people
      ? people.filter(
          (member) =>
            is(entry, member) &&
            (attendance.people?.[member.user_id!] ?? "not_invited") ===
              "not_invited",
        ).length
      : null;
  };
  const leftOut = named.filter(
    (entry) =>
      attendance.off?.includes(entry) ||
      attendance.roles[entry] === "not_invited",
  );
  const everyone =
    roles && people
      ? people.filter(
          (member) =>
            attendance.people?.[member.user_id!] !== "not_invited" &&
            !leftOut.some((entry) => is(entry, member)),
        ).length
      : null;
  const at = (id: string) => {
    if (id === NO_BASE_ROLE_ENTRY) return Number.MAX_SAFE_INTEGER;
    const index = roles?.findIndex((role) => role.id === id) ?? -1;
    return index === -1 ? (roles?.length ?? 0) : index;
  };
  return {
    everyone,
    countOf,
    lines: (ids) => {
      if (!roles || (!people && !failed)) return [];
      return [...ids]
        .sort((a, b) => at(a) - at(b))
        .map((id) => ({
          id,
          count: lineCount(id),
          color: roles.find((role) => role.id === id)?.color ?? null,
        }))
        .filter((line) => line.count !== 0);
    },
  };
}

/** {@link eventWhoReach} for this chapter. */
export function useEventWhoReach(
  attendance: EventAttendanceDraft,
  options: { enabled?: boolean } = {},
): EventWhoReach {
  const enabled = options.enabled ?? true;
  const { data: roles } = useRoles({ enabled });
  const members = useMembers({ enabled });
  return useMemo(
    () =>
      eventWhoReach(attendance, roles, members.data ?? null, members.isError),
    [attendance, roles, members.data, members.isError],
  );
}
