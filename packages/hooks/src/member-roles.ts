"use client";

import { useEffect, useRef, useState } from "react";
import { isEveryoneRole, rolesAfterSave } from "@repo/validation";
import type { ChapterRole } from "./chapter-roles";
import {
  assignsRole,
  isWildcardRole,
  memberStanding,
  type Reach,
  type TieredRole,
  type TierRow,
} from "./role-tiers";
import { useUpdateMemberRoles } from "./use-members";

/**
 * A member's roles as one list that both gives and takes (#7898, row 1), as
 * today's member sheet sets them (`member-assignments.tsx`, phone
 * `member-roles-sheet.tsx`): every role the viewer may set, ticked when the
 * member holds it, and the roles the member holds that the viewer can't
 * change, ticked with a lock. Web's Roles dialog
 * (`apps/web/frapp/directory/member-roles.tsx`) and the phone's sheet
 * (`apps/mobile/frapp/directory/member-roles-sheet.tsx`) both draw it.
 *
 * Each tick saves at once through `PATCH /v1/members/{id}/roles`, settled as
 * the API settles it (`rolesAfterSave`: Everyone stays, a base role picked
 * takes the others away), one after another so two quick ticks both land.
 * The API checks the rank again and refuses what the viewer may not change;
 * its words are shown, never re-derived here.
 */

/** One row of the list: its role, whether it is held, and whether the viewer may change it. */
export type MemberRoleRow = {
  id: string;
  name: string;
  color: ChapterRole["color"];
  held: boolean;
  /** The viewer can't give or take it (a locked role, or one out of their reach). */
  locked: boolean;
};

export const MEMBER_ROLES_WORDS = {
  title: "Roles",
  /** The row's hover word when the viewer can't change it. */
  lockedWord: "You can't change this role",
  find: "Find a role",
  done: "Done",
  failed: "Couldn't change their roles",
  /** A screen reader's word for a row's tick. */
  holds: (role: string) => `Holds ${role}`,
} as const;

/**
 * The rows, in the chapter's role order: what the viewer may give
 * (`givable`, the rank rules already applied) and what the member holds,
 * the Everyone role left out. A held role outside `givable` is locked.
 */
export function memberRoleRows(input: {
  roles: readonly ChapterRole[];
  givable: readonly Pick<ChapterRole, "id">[];
  held: readonly string[];
}): MemberRoleRow[] {
  const may = new Set(input.givable.map((role) => role.id));
  const holds = new Set(input.held);
  return input.roles
    .filter((role) => !role.everyone && (may.has(role.id) || holds.has(role.id)))
    .map((role) => ({
      id: role.id,
      name: role.name,
      color: role.color,
      held: holds.has(role.id),
      locked: !may.has(role.id),
    }));
}

/** The role ids a tick asks for, settled as the API settles them. */
export function memberRolesAfterTick(
  current: readonly string[],
  roleId: string,
  give: boolean,
  roles: readonly ChapterRole[],
): string[] {
  return rolesAfterSave(
    give
      ? [...new Set([...current, roleId])]
      : current.filter((id) => id !== roleId),
    current,
    roles,
  );
}

export function useMemberRoles({
  memberId,
  roles,
  givable,
  held,
  say,
}: {
  /** `members.id`, which the write takes. */
  memberId: string | null;
  roles: readonly ChapterRole[];
  givable: readonly Pick<ChapterRole, "id">[];
  /** The role ids the member holds, as last read. */
  held: readonly string[];
  say: (line: string, error: unknown) => void;
}) {
  const update = useUpdateMemberRoles();
  // What the last save left, so the next tick builds on it, not on a read
  // that hasn't come back yet.
  const latest = useRef<readonly string[]>(held);
  const [shown, setShown] = useState<{
    from: string;
    ids: readonly string[];
  } | null>(null);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const heldKey = held.join(",");
  useEffect(() => {
    latest.current = held;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heldKey]);

  // A fresh read replaces what this list last showed.
  const current = shown && shown.from === heldKey ? shown.ids : held;

  const mark = (roleId: string, on: boolean) =>
    setPending((prev) => {
      const next = new Set(prev);
      if (on) next.add(roleId);
      else next.delete(roleId);
      return next;
    });

  const toggle = (roleId: string) => {
    if (!memberId || pending.has(roleId)) return;
    const row = memberRoleRows({ roles, givable, held: current }).find(
      (each) => each.id === roleId,
    );
    if (!row || row.locked) return;
    const give = !row.held;
    mark(roleId, true);
    queue.current = queue.current
      .then(async () => {
        const requested = memberRolesAfterTick(latest.current, roleId, give, roles);
        try {
          await update.mutateAsync({ id: memberId, role_ids: requested });
          latest.current = requested;
          setShown({ from: heldKey, ids: requested });
        } catch (error) {
          say(MEMBER_ROLES_WORDS.failed, error);
        }
      })
      .finally(() => mark(roleId, false));
  };

  return {
    rows: memberRoleRows({ roles, givable, held: current }),
    pending,
    toggle,
  };
}

/** The words of a role's holder rows in Settings › Role › Members (#7898 row 1). */
export const ROLE_HOLDER_WORDS = {
  remove: (name: string, role: string) => `Remove ${name} from ${role}`,
  removed: (name: string, role: string) => `${name} no longer holds ${role}`,
} as const;

/**
 * Whether a role's holder row offers Remove (#7898 row 1), on both apps: the
 * viewer may change the role (`writable`) and manage roles, it isn't the
 * Everyone role or the President's, and the member sits within the viewer's
 * reach by the rank rules, as giving the role is gated. The API checks all of
 * it again.
 */
export function holderTakeable(input: {
  writable: boolean;
  canManage: boolean;
  reach: Reach;
  role: TieredRole;
  roles: readonly TieredRole[];
  tiers: readonly TierRow[];
  member: { user_id: string; role_ids?: readonly string[] | null };
}): boolean {
  const { reach, role, roles, tiers, member } = input;
  return (
    input.writable &&
    input.canManage &&
    reach.known &&
    !isEveryoneRole(role) &&
    !isWildcardRole(role) &&
    assignsRole(
      reach,
      role,
      tiers,
      memberStanding(
        reach,
        { userId: member.user_id, roleIds: member.role_ids ?? [] },
        roles,
        tiers,
      ),
    )
  );
}
