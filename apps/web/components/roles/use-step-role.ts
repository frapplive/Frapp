"use client";

import { useState } from "react";
import { useReorderRoles } from "@repo/hooks";
import { planRoleStep, type RoleStep } from "@repo/hooks/role-step";
import type { TieredRole } from "@repo/hooks/role-tiers";

/**
 * Move a role one place up or down its own list (its tier, outside the
 * tiers, or Non-chapter business): Move up and Move down in the role row's ⋯
 * and the role page's ⋯ (#6029). The list's new order is `planRoleStep`, the
 * phone's too, sent as one `PUT /v1/roles/order` that fully applies or fully
 * fails, with the order it was planned from (#4596): the API answers 409
 * when another officer has moved the list since.
 *
 * A step is offered only when the officer can reach every role it writes
 * (`canWrite`, the rank rules), since the API refuses the whole step
 * otherwise, and not while another step is saving: `useReorderRoles`
 * settles only once the roles are read again, so the next step is planned
 * from the saved order.
 */
export function useStepRole(
  roles: readonly TieredRole[],
  tiers: readonly { id: string }[],
  canWrite: (role: TieredRole) => boolean,
) {
  const reorderRoles = useReorderRoles();
  const [busy, setBusy] = useState(false);

  function plan(role: TieredRole, by: -1 | 1): RoleStep | null {
    return planRoleStep(roles, new Set(tiers.map((tier) => tier.id)), role, by);
  }

  function canStep(role: TieredRole, by: -1 | 1): boolean {
    if (busy) return false;
    const step = plan(role, by);
    if (!step) return false;
    const byId = new Map(roles.map((candidate) => [candidate.id, candidate]));
    return step.writes.every((write) => {
      const target = byId.get(write.id);
      return !!target && canWrite(target);
    });
  }

  async function step(role: TieredRole, by: -1 | 1): Promise<void> {
    if (!canStep(role, by)) return;
    const planned = plan(role, by);
    if (!planned) return;
    setBusy(true);
    try {
      await reorderRoles.mutateAsync({
        roleIds: planned.roleIds,
        previousRoleIds: planned.previousRoleIds,
      });
    } finally {
      setBusy(false);
    }
  }

  return { canStep, step, pending: busy };
}
