import { useMemo } from "react";
import {
  BASE_ROLE_SYSTEM_KEYS,
  EVERYONE_ROLE_NAME,
  isBaseRole,
} from "@repo/validation";
import { parseChapterRoles, toRoleOptions } from "./chapter-roles";
import { useInvitableRoleIds } from "./use-invites";
import { useCurrentChapter } from "./use-chapters";
import { useOrgConfig } from "./use-org-config";
import { useRoles } from "./use-roles";

/** What a role picker calls the Everyone role (#4191): joining with no role. */
export const NO_ROLE_LABEL = "No role";

/**
 * The Everyone role's seeded name before #4191 renamed it Everyone
 * (`EVERYONE_ROLE_NAME`). A legacy chapter's role that predates the
 * `system_key` is found by it, and the API still reads it as Everyone, so a
 * picker can hold it before the roles load.
 */
export const LEGACY_MEMBER_ROLE_NAME = "Member";

/** A role an invite or a chapter link can grant, as a picker shows it. */
export type InviteRoleChoice = {
  id: string;
  /** What the API takes and stores (`invites.role`). */
  name: string;
  /** What the picker shows: the name, or `No role` for Everyone. */
  label: string;
};

/**
 * The roles the caller may hand out with an invite or a chapter link
 * (#4546, #5633), and which to start on, for web and the phone alike.
 *
 * - Locked roles (one holding `*`) are left out: an invite can't grant them.
 *   So is a role the caller couldn't invite someone into
 *   (`useInvitableRoleIds`); until that list loads, or if it fails, every
 *   other role is offered and the API still refuses the rest.
 * - Everyone is first, as `No role`, then the rest by name.
 * - `defaultRole` is the chapter's configured default invite role when it is
 *   one of these, else Everyone, as the API's own fallback lands
 *   (`InviteService.resolveInviteRole`), found by `system_key` and then by its
 *   seeded name, so a renamed Everyone is still the one. Never the
 *   alphabetically first role: on a chapter with no default set (most of
 *   them) that would be Alumni, and hand new members its restrictions. Only
 *   with neither does it take the first. The config read is officer-only
 *   (`chapter-config:view`); without it the default is Everyone.
 *
 * The same choices split for a picker that gives several roles (#8315): the
 * invite's own role is one base role or none, and any number of others ride
 * beside it.
 *
 * - `everyone`: the Everyone choice (`No role`), or undefined when it isn't
 *   offered.
 * - `bases`: the base roles on offer, in base order (New Member, Actives,
 *   Alumni), whatever the chapter renamed them.
 * - `extras`: every other choice, neither a base role nor Everyone, by name:
 *   what may ride beside the invite's own role (`extraRoles`).
 */
export function useInviteRoleChoices(): {
  choices: InviteRoleChoice[];
  defaultRole: string | undefined;
  everyone: InviteRoleChoice | undefined;
  bases: InviteRoleChoice[];
  extras: InviteRoleChoice[];
} {
  const rolesQuery = useRoles();
  const invitableQuery = useInvitableRoleIds();
  // A council has no chapter config to read (`/chapters/:id/config` serves
  // chapters only, #5933), so its default is Everyone, as the API's is.
  const kind = useCurrentChapter().data?.kind;
  const configQuery = useOrgConfig({
    enabled: kind !== undefined && kind !== "council",
  });
  const configuredId = configQuery.data?.default_invite_role_id;

  const value = useMemo(() => {
    const parsed = parseChapterRoles(rolesQuery.data);
    const everyoneId = parsed.find((role) => role.everyone)?.id;
    const roleById = new Map(parsed.map((role) => [role.id, role]));
    const allowed = invitableQuery.data ? new Set(invitableQuery.data) : null;
    const choices: InviteRoleChoice[] = toRoleOptions(rolesQuery.data, "keep", {
      dropLocked: true,
    })
      .filter((role) => !allowed || allowed.has(role.id))
      .sort(
        (first, second) =>
          Number(second.id === everyoneId) - Number(first.id === everyoneId) ||
          first.name.localeCompare(second.name),
      )
      .map((role) => ({
        id: role.id,
        name: role.name,
        label: role.id === everyoneId ? NO_ROLE_LABEL : role.name,
      }));
    const defaultRole =
      choices.find((choice) => choice.id === configuredId)?.name ??
      choices.find((choice) => choice.id === everyoneId)?.name ??
      choices.find((choice) => choice.name === LEGACY_MEMBER_ROLE_NAME)?.name ??
      choices[0]?.name;
    const everyone = choices.find((choice) => choice.id === everyoneId);
    const baseRank = (choice: InviteRoleChoice) =>
      (BASE_ROLE_SYSTEM_KEYS as readonly (string | null | undefined)[]).indexOf(
        roleById.get(choice.id)?.system_key,
      );
    const bases = choices
      .filter((choice) => isBaseRole(roleById.get(choice.id)))
      .sort((first, second) => baseRank(first) - baseRank(second));
    const extras = choices.filter(
      (choice) =>
        choice.id !== everyoneId && !isBaseRole(roleById.get(choice.id)),
    );
    return { choices, defaultRole, everyone, bases, extras };
  }, [rolesQuery.data, invitableQuery.data, configuredId]);

  return value;
}

/**
 * The roles an invite or a link gives, by name, as a line names them
 * (#8315): its own role, then its other roles. Everyone drops out when there
 * are others, since every member holds it ("Treasurer", not "Everyone,
 * Treasurer").
 */
export function grantedRoleNames(
  role: string,
  extraRoles: readonly string[],
): string[] {
  return role === EVERYONE_ROLE_NAME && extraRoles.length > 0
    ? [...extraRoles]
    : [role, ...extraRoles];
}

/**
 * Whether two invites give the same roles (#8315), whichever of them each
 * was made under: Everyone + Treasurer gives what Treasurer does.
 */
export function grantsSameRoles(
  a: { role: string; extraRoles: readonly string[] },
  b: { role: string; extraRoles: readonly string[] },
): boolean {
  const left = new Set(grantedRoleNames(a.role, a.extraRoles));
  const right = new Set(grantedRoleNames(b.role, b.extraRoles));
  return left.size === right.size && [...left].every((n) => right.has(n));
}

/**
 * The label for an invite's or a link's stored role name: the picker's
 * label when the role is still offered, `No role` for Everyone by name, else
 * the name as stored (a role since deleted; the API sends a renamed role's
 * current name, #7613).
 */
export function inviteRoleLabel(
  roleName: string,
  choices: readonly InviteRoleChoice[],
): string {
  return (
    choices.find((choice) => choice.name === roleName)?.label ??
    (roleName === EVERYONE_ROLE_NAME ? NO_ROLE_LABEL : roleName)
  );
}
