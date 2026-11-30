import {
  isEveryoneRole,
  roleListKey,
  roleOrderWrites,
  type RoleOrderWrite,
} from "@repo/validation";
import { byDisplayOrder, type TieredRole } from "./role-tiers";

/*
 * Move up and Move down for a role (#6029), on web and the phone: the list's
 * new order, which each app sends as one `PUT /v1/roles/order` (#4596), and
 * the `display_order` writes the API makes for it. Pure, so both apps share
 * one copy and its spec (`@repo/hooks/role-step`).
 */

/** One write a step makes: the role's id and its new `display_order`. */
export type RoleStepWrite = RoleOrderWrite;

/** One step: the list's role ids in their new order, and what it writes. */
export type RoleStep = { roleIds: string[]; writes: RoleStepWrite[] };

/**
 * Moving `role` one place up (`-1`) or down (`1`) its own list, or `null`
 * when it has no neighbour that way (or is the Everyone role, which is in no
 * list and never written). Which roles the step writes is
 * `roleOrderWrites`, the API's own rule: a swap writes two, and a list with a
 * tie is numbered afresh.
 */
export function planRoleStep(
  roles: readonly TieredRole[],
  tierIds: ReadonlySet<string>,
  role: TieredRole,
  by: -1 | 1,
): RoleStep | null {
  if (isEveryoneRole(role)) return null;
  const key = roleListKey(role, tierIds);
  const list = roles
    .filter(
      (candidate) =>
        !isEveryoneRole(candidate) && roleListKey(candidate, tierIds) === key,
    )
    .sort(byDisplayOrder);
  const index = list.findIndex((candidate) => candidate.id === role.id);
  const neighbour = index < 0 ? undefined : list[index + by];
  if (!neighbour) return null;

  const roleIds = list.map((candidate) => candidate.id);
  roleIds[index] = neighbour.id;
  roleIds[index + by] = role.id;
  return { roleIds, writes: roleOrderWrites(list, roleIds) };
}
