import { isWildcardRole, reachesRole, type TieredRole } from "./role-tiers";
import {
  ROLES_PAGE_WORDS,
  useStepRole,
  type RolesPageData,
} from "./roles-page";
import type { RolesFailed, RolesMenuItem } from "./roles-view-model";

/*
 * The parts a role's ⋯ shares wherever it opens (#7900): Move up and Move
 * down, offered only where a step can be made, and Delete role, never on a
 * system role. The role page's menu (`useRoleView`) and a role row's
 * (`useRoleRowMenus`) both build from these, so who may step or delete a
 * role is written once. Every step takes `roles:manage` with the rank rules
 * (`PUT /v1/roles/order`), as the API holds them.
 */

type RoleMenuStepsEnv = {
  isOffline: boolean;
  failed: RolesFailed;
};

/** Move up and Move down for any role on the page, and its Delete item. */
export function useRoleMenuSteps(
  data: RolesPageData,
  { isOffline, failed }: RoleMenuStepsEnv,
) {
  const { roles, tiers, reach, canManage } = data;
  const stepper = useStepRole(
    roles,
    tiers,
    (target) =>
      canManage &&
      (isWildcardRole(target)
        ? reach.wildcard
        : reachesRole(reach, target, tiers)),
  );

  /** Move up, then Move down, each only where the role can step that way. */
  function stepsFor(role: TieredRole): RolesMenuItem[] {
    const steps: RolesMenuItem[] = [];
    for (const [kind, by, label] of [
      ["moveUp", -1, ROLES_PAGE_WORDS.moveUp],
      ["moveDown", 1, ROLES_PAGE_WORDS.moveDown],
    ] as const) {
      if (!stepper.canStep(role, by)) continue;
      steps.push({
        kind,
        label,
        track: "role-menu-steps: label",
        disabled: isOffline,
        onSelect: () =>
          void stepper
            .step(role, by)
            .catch((error: unknown) =>
              failed(ROLES_PAGE_WORDS.moveFailed(role.name), error),
            ),
      });
    }
    return steps;
  }

  /** Delete role, which asks first (`ask`); none on a system role. */
  function deleteFor(
    role: TieredRole,
    { pending, ask }: { pending: boolean; ask: () => void },
  ): RolesMenuItem[] {
    if (role.is_system) return [];
    return [
      {
        kind: "delete",
        label: ROLES_PAGE_WORDS.deleteRole,
        danger: true,
        disabled: isOffline || pending,
        onSelect: ask,
      },
    ];
  }

  return { stepsFor, deleteFor };
}
