import {
  isBaseRole,
  isEveryoneRole,
  needsBaseRole,
  type EveryoneSaveRole,
} from "./everyone-role";

/**
 * What a role's holders are included in (#8816): four switches on the role's
 * page, one per area, and the one answer every limit reads from them
 * (`spec/behavior/rbac.md` § Included in).
 *
 * A switch says what "everyone" means. With it off, the role's holders are
 * left out of what is for everyone:
 *
 * - **events**: a new event for everyone doesn't invite them, so they don't
 *   see it;
 * - **tasks**: a new task for everyone gives them no copy, and a task up for
 *   grabs for anyone isn't offered to them;
 * - **study hours**: they log none and are held to no goal;
 * - **points**: they aren't on the board until they have points, which still
 *   count.
 *
 * Off on any role a member holds wins. Naming a role or a person always
 * reaches them, whatever the switches say. A member who holds none of the
 * chapter's base roles (New Member, Actives, Alumni) is left out of all four
 * until an officer gives them one (Paul, 2026-12-23).
 *
 * Events and tasks already made keep who they were for: the switches are read
 * when one is made. Study hours, points and Up for grabs read them live.
 */
export const ROLE_AREAS = ["events", "tasks", "study_hours", "points"] as const;

export type RoleArea = (typeof ROLE_AREAS)[number];

/** The `roles` column and `GET /v1/roles` field behind each switch. */
export const ROLE_AREA_FIELDS = {
  events: "included_in_events",
  tasks: "included_in_tasks",
  study_hours: "included_in_study_hours",
  points: "included_in_points",
} as const satisfies Record<RoleArea, string>;

export type RoleAreaField = (typeof ROLE_AREA_FIELDS)[RoleArea];

/** The four switches as a role row carries them; absent reads as on. */
export type RoleInclusion = Partial<Record<RoleAreaField, boolean | null>>;

/**
 * The four switches off a role row read without a schema (`GET /v1/roles`
 * declares none): only `false` is off, so a row from before the switches
 * reads as included in everything.
 */
export function readRoleInclusion(
  row: Readonly<Record<string, unknown>>,
): Record<RoleAreaField, boolean> {
  return {
    included_in_events: row.included_in_events !== false,
    included_in_tasks: row.included_in_tasks !== false,
    included_in_study_hours: row.included_in_study_hours !== false,
    included_in_points: row.included_in_points !== false,
  };
}

/** A role as the rule reads one. */
export interface RoleInclusionSource extends RoleInclusion {
  id: string;
  system_key?: string | null;
}

/**
 * Whether a role's holders are included in `area`. The Everyone role has no
 * switches: it is what "everyone" is before anyone is left out.
 */
export function roleIncludes(
  role: Omit<RoleInclusionSource, "id">,
  area: RoleArea,
): boolean {
  return isEveryoneRole(role) || role[ROLE_AREA_FIELDS[area]] !== false;
}

/** The ids of the roles whose switch for `area` is off. */
export function roleIdsLeftOutOf(
  roles: readonly RoleInclusionSource[],
  area: RoleArea,
): string[] {
  return roles
    .filter((role) => !roleIncludes(role, area))
    .map((role) => role.id);
}

/** Why a member is left out of an area. */
export type LeftOutReason =
  { kind: "role"; roleId: string } | { kind: "no_base_role" };

/**
 * The shared answer: why what is for everyone in `area` leaves out a member
 * holding `heldRoleIds`, or `null` when it includes them. A role whose switch
 * is off answers before the missing base role, since it is what an officer
 * would change.
 */
export function leftOutOf(
  roles: readonly RoleInclusionSource[],
  area: RoleArea,
  heldRoleIds: readonly string[],
): LeftOutReason | null {
  const held = new Set(heldRoleIds.map((id) => id.toLowerCase()));
  const off = roles.find(
    (role) => held.has(role.id.toLowerCase()) && !roleIncludes(role, area),
  );
  if (off) return { kind: "role", roleId: off.id };
  return needsBaseRole(roles, heldRoleIds) ? { kind: "no_base_role" } : null;
}

/**
 * How a Who list keys members with no base role, beside role ids: it is no
 * role, so a request says it in a field of its own.
 */
export const NO_BASE_ROLE_ENTRY = "no-base-role";

/**
 * Whom "everyone" leaves out of `area` in this chapter, as the forms list
 * them: the roles whose switch is off, then {@link NO_BASE_ROLE_ENTRY} where
 * the chapter has base roles.
 */
export function leftOutEntries(
  roles: readonly RoleInclusionSource[],
  area: RoleArea,
): string[] {
  return [
    ...roleIdsLeftOutOf(roles, area),
    // Asked of a member holding nothing: true only where there are base roles.
    ...(needsBaseRole(roles, []) ? [NO_BASE_ROLE_ENTRY] : []),
  ];
}

/** The chapter's base role ids: New Member, Actives and Alumni. */
export function chapterBaseRoleIds(
  roles: readonly EveryoneSaveRole[],
): string[] {
  return roles.filter(isBaseRole).map((role) => role.id);
}

/**
 * Whether a role's page shows the four switches: every role except Everyone,
 * and not one members give themselves, which always keeps all four on.
 */
export function roleHasInclusionSwitches(role: {
  system_key?: string | null;
  self_assignable?: boolean | null;
}): boolean {
  return !isEveryoneRole(role) && role.self_assignable !== true;
}

/** Turning a switch off on the Everyone role: 400. */
export const EVERYONE_INCLUDED_CODE = "role.everyone_fixed";

/** The words the switches use, on web and the phone. */
export const ROLE_INCLUSION_COPY = {
  /** The group's heading on the role's page. */
  heading: "Included in",
  rows: {
    events: "Events for everyone",
    tasks: "Tasks for everyone",
    study_hours: "Study hours",
    points: "Points",
  } satisfies Record<RoleArea, string>,
  /** The API's refusal of a switch turned off on the Everyone role. */
  everyoneFixed: "The Everyone role is always included.",
} as const;
