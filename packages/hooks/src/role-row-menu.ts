import { useState } from "react";
import {
  deleteRoleConfirm,
  isActiveRole,
  isEveryoneRole,
} from "@repo/validation";
import { isWildcardRole, reachesRole, type TieredRole } from "./role-tiers";
import {
  ROLES_PAGE_WORDS,
  useStepRole,
  type RolesPageData,
} from "./roles-page";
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
 * The rules are the role page's (`useRoleView`): only a role the caller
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
  const { roles, tiers, reach, canManage } = data;
  const updateRole = useUpdateRole();
  const deleteRole = useDeleteRole();
  const [deleting, setDeleting] = useState<TieredRole | null>(null);
  const stepper = useStepRole(
    roles,
    tiers,
    (target) =>
      canManage &&
      (isWildcardRole(target)
        ? reach.wildcard
        : reachesRole(reach, target, tiers)),
  );

  function menuFor(role: TieredRole): RolesMenuItem[] {
    if (!canManage || isEveryoneRole(role)) return [];
    if (!reachesRole(reach, role, tiers)) return [];
    const steps: RolesMenuItem[] = [];
    for (const [kind, by, label] of [
      ["moveUp", -1, ROLES_PAGE_WORDS.moveUp],
      ["moveDown", 1, ROLES_PAGE_WORDS.moveDown],
    ] as const) {
      if (!stepper.canStep(role, by)) continue;
      steps.push({
        kind,
        label,
        disabled: isOffline,
        onSelect: () =>
          void stepper
            .step(role, by)
            .catch((error: unknown) =>
              failed(ROLES_PAGE_WORDS.moveFailed(role.name), error),
            ),
      });
    }
    if (!role.self_assignable && !isActiveRole(role)) {
      const where = roleTierChoices(data, role);
      const choices = where.options
        .filter((option) => option.value !== where.value)
        .map((option) => ({
          key: option.value,
          label: option.label,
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
    const removal: RolesMenuItem[] = role.is_system
      ? []
      : [
          {
            kind: "delete",
            label: ROLES_PAGE_WORDS.deleteRole,
            danger: true,
            disabled: isOffline || deleteRole.isPending,
            onSelect: () => setDeleting(role),
          },
        ];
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
