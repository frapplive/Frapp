import { useState } from "react";
import {
  deleteRoleConfirm,
  isActiveRole,
  isEveryoneRole,
} from "@repo/validation";
import { useRoleMenuSteps } from "./role-menu-steps";
import { reachesRole, type TieredRole } from "./role-tiers";
import { ROLES_PAGE_WORDS, type RolesPageData } from "./roles-page";
import {
  rolesMenu,
  type RolesFailed,
  type RolesMenuItem,
} from "./roles-view-model";
import { roleTierChoices } from "./use-role-view";
import { useDeleteRole, useUpdateRole } from "./use-roles";

/*
 * A role row's ⋯ on Settings › Roles and permissions (#7900, row 11; today's
 * `apps/web/components/roles/roles-overview.tsx` row menu): Move up, Move
 * down, Move to, then a line and Delete role, asked first. Web
 * (`apps/web/frapp/settings/roles-page.tsx`) opens it from the row's ⋯ and
 * a right click; the phone (`apps/mobile/frapp/settings/roles-screen.tsx`)
 * from the row's ⋯ and a long press.
 *
 * The rules are the role page's (`useRoleView`), and its Move up, Move
 * down and Delete come from the same builder (`useRoleMenuSteps`): only a role the caller
 * reaches has a menu, Everyone has none, a system role can't be deleted,
 * and a step is offered only where it can be made. Move to lists only the
 * places the caller reaches (`roleTierChoices`), never greyed; Actives
 * stays in its tier and a Non-chapter business role outside the tiers, as
 * the API holds them (#5802, #4958). Every write takes `roles:manage` with
 * the rank rules (`PUT /v1/roles/order`, `PATCH` and `DELETE /v1/roles/:id`).
 */

type RoleRowMenuEnv = {
  isOffline: boolean;
  failed: RolesFailed;
};

/** Every role row's menu on the page, and the one Delete it asks about. */
export function useRoleRowMenus(
  data: RolesPageData,
  { isOffline, failed }: RoleRowMenuEnv,
) {
  const { tiers, reach, canManage } = data;
  const updateRole = useUpdateRole();
  const deleteRole = useDeleteRole();
  const [deleting, setDeleting] = useState<TieredRole | null>(null);
  const { stepsFor, deleteFor } = useRoleMenuSteps(data, {
    isOffline,
    failed,
  });

  function menuFor(role: TieredRole): RolesMenuItem[] {
    if (!canManage || isEveryoneRole(role)) return [];
    if (!reachesRole(reach, role, tiers)) return [];
    const steps = stepsFor(role);
    if (!role.self_assignable && !isActiveRole(role)) {
      const where = roleTierChoices(data, role);
      const choices = where.options
        .filter((option) => option.value !== where.value)
        .map((option) => ({
          key: option.value,
          label: option.label,
          track: "role-row-menu: option label",
          onSelect: () =>
            void updateRole
              .mutateAsync({
                id: role.id,
                body: { tier_id: where.tierIdOf(option.value) },
              })
              .catch((error: unknown) =>
                failed(ROLES_PAGE_WORDS.moveFailed(role.name), error),
              ),
        }));
      if (choices.length > 0) {
        steps.push({
          kind: "moveTo",
          label: ROLES_PAGE_WORDS.moveTo,
          disabled: isOffline || updateRole.isPending,
          choices,
        });
      }
    }
    const removal = deleteFor(role, {
      pending: deleteRole.isPending,
      ask: () => setDeleting(role),
    });
    return rolesMenu(steps, removal);
  }

  const remove = () => {
    const role = deleting;
    setDeleting(null);
    if (!role) return;
    deleteRole
      .mutateAsync(role.id)
      .catch((error: unknown) =>
        failed(ROLES_PAGE_WORDS.deleteFailed(role.name), error),
      );
  };

  return {
    menuFor,
    /** The role whose Delete is being asked about, or null. */
    deleting,
    confirmWords: deleteRoleConfirm(deleting?.name ?? ""),
    cancelDelete: () => setDeleting(null),
    remove,
  };
}
