"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LOCKED_WORDS, isEveryoneRole, rolesAfterSave } from "@repo/validation";
import type { ChapterRole } from "./chapter-roles";
import {
  assignsRole,
  isWildcardRole,
  memberStanding,
  type Reach,
  type TieredRole,
  type TierRow,
} from "./role-tiers";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useGiveRole, useUpdateMemberRoles } from "./use-members";
import type { Tell } from "./use-failure-line";

/**
 * A member's roles as one list that both gives and takes (#7898, row 1), as
 * today's member sheet sets them (`member-assignments.tsx`, phone
 * `member-roles-sheet.tsx`): every role the viewer may give, ticked when the
 * member holds it, and the roles the member holds, with a lock on each one
 * the viewer can't take away. Web's Roles dialog
 * (`apps/web/frapp/directory/member-roles.tsx`) and the phone's sheet
 * (`apps/mobile/frapp/directory/member-roles-sheet.tsx`) both draw it.
 *
 * Each tick saves at once, one after another so two quick ticks both land,
 * and never from a stale copy of the member's roles: a give goes through
 * `POST /v1/members/give-role`, which adds the role to what the server reads
 * then; a take reads the member again and sends that list less the role,
 * settled as the API settles it (`rolesAfterSave`). So a role another
 * officer gave or took meanwhile is never undone. The API checks the rank
 * again and refuses what the viewer may not change; its words are shown.
 */

/** One row of the list: its role, whether it is held, and whether the viewer may change it. */
export type MemberRoleRow = {
  id: string;
  name: string;
  color: ChapterRole["color"];
  held: boolean;
  /** The viewer can't take it away (a locked role, or one out of their reach). */
  locked: boolean;
};

export const MEMBER_ROLES_WORDS = {
  title: "Roles",
  /** The row's hover word when the viewer can't change it. */
  lockedWord: LOCKED_WORDS.rank,
  find: "Find a role",
  done: "Done",
  failed: "Couldn't change their roles",
  /** A screen reader's word for a row's tick. */
  holds: (role: string) => `Holds ${role}`,
} as const;

/**
 * The rows, in the chapter's role order: what the viewer may give
 * (`givable`, the rank and permission rules already applied) and what the
 * member holds, the Everyone role left out. A held role is locked unless
 * it is in `takeable` (the rank rules only: taking needs no permission
 * check, `Directory.takeableRolesFor`); `takeable` left out is `givable`.
 */
export function memberRoleRows(input: {
  roles: readonly ChapterRole[];
  givable: readonly Pick<ChapterRole, "id">[];
  takeable?: readonly Pick<ChapterRole, "id">[];
  held: readonly string[];
}): MemberRoleRow[] {
  const may = new Set(input.givable.map((role) => role.id));
  const mayTake = new Set(
    (input.takeable ?? input.givable).map((role) => role.id),
  );
  const holds = new Set(input.held);
  return input.roles
    .filter(
      (role) => !role.everyone && (may.has(role.id) || holds.has(role.id)),
    )
    .map((role) => {
      const held = holds.has(role.id);
      return {
        id: role.id,
        name: role.name,
        color: role.color,
        held,
        locked: held ? !mayTake.has(role.id) : !may.has(role.id),
      };
    });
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

/**
 * Take one role from a member, from a fresh read of their roles, never the
 * screen's copy (#7898 review): Settings › Role › Members and the Roles list
 * both take this way. The member lists are read again however it ends, so a
 * refusal doesn't leave a stale copy behind.
 */
export function useTakeRole() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const update = useUpdateMemberRoles();
  return {
    pending: update.isPending,
    take: async (input: {
      /** `members.id`, which the write takes. */
      memberId: string;
      /** `users.id`, which the fresh read takes. */
      userId: string;
      roleId: string;
      roles: readonly ChapterRole[];
    }) => {
      try {
        const { data, error } = await client.GET(
          "/v1/members/by-user/{userId}",
          { params: { path: { userId: input.userId } } },
        );
        if (error) throw error;
        const current = data.role_ids ?? [];
        if (!current.includes(input.roleId)) return;
        await update.mutateAsync({
          id: input.memberId,
          role_ids: memberRolesAfterTick(
            current,
            input.roleId,
            false,
            input.roles,
          ),
        });
      } catch (error) {
        void queryClient.invalidateQueries({
          queryKey: ["members", chapterId],
        });
        throw error;
      }
    },
  };
}

export function useMemberRoles({
  memberId,
  userId,
  roles,
  givable,
  takeable,
  held,
  say,
}: {
  /** `members.id`, which the writes take. */
  memberId: string | null;
  /** `users.id`, which the fresh read before a take uses. */
  userId: string;
  roles: readonly ChapterRole[];
  givable: readonly Pick<ChapterRole, "id">[];
  takeable?: readonly Pick<ChapterRole, "id">[];
  /** The role ids the member holds, as last read. */
  held: readonly string[];
  /** How the app says what a write did (`MemberPageSay`'s shape). */
  say: {
    toast: Tell;
    failedLine: (title: string, error: unknown) => string;
  };
}) {
  const give = useGiveRole();
  const takeRole = useTakeRole();
  // What each tick asked for, for this member only: a sheet reused for
  // another member starts clean. While a tick saves it shows at once; once
  // saved, it shows until a new read of the member lands (`after`, the read
  // it was saved against), and the read takes over again, so a later change
  // by another officer is never hidden behind it.
  const [asked, setAsked] = useState<{
    memberId: string | null;
    byRole: Readonly<Record<string, { on: boolean; after: string | null }>>;
  }>({ memberId, byRole: {} });
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const heldKey = held.join(",");
  // The newest read's key, for a save that finishes after it.
  const lastKey = useRef(heldKey);
  useEffect(() => {
    lastKey.current = heldKey;
  }, [heldKey]);

  const byRole = asked.memberId === memberId ? asked.byRole : {};
  const current = new Set(held);
  for (const [roleId, intent] of Object.entries(byRole)) {
    if (intent.after !== null && intent.after !== heldKey) continue;
    if (intent.on) current.add(roleId);
    else current.delete(roleId);
  }
  const rows = memberRoleRows({ roles, givable, takeable, held: [...current] });

  const remember = (
    roleId: string,
    intent: { on: boolean; after: string | null } | null,
  ) =>
    setAsked((prev) => {
      const base = prev.memberId === memberId ? prev.byRole : {};
      const next = { ...base };
      if (intent === null) delete next[roleId];
      else next[roleId] = intent;
      return { memberId, byRole: next };
    });
  const mark = (roleId: string, on: boolean) =>
    setPending((prev) => {
      const next = new Set(prev);
      if (on) next.add(roleId);
      else next.delete(roleId);
      return next;
    });

  const toggle = (roleId: string) => {
    if (!memberId || pending.has(roleId)) return;
    const row = rows.find((each) => each.id === roleId);
    if (!row || row.locked) return;
    const on = !row.held;
    const id = memberId;
    mark(roleId, true);
    remember(roleId, { on, after: null });
    queue.current = queue.current
      .then(async () => {
        try {
          if (on) {
            const [answer] = await give.mutateAsync({
              role_id: roleId,
              member_ids: [id],
            });
            if (
              answer?.outcome !== "given" &&
              answer?.outcome !== "already_held"
            ) {
              remember(roleId, null);
              say.toast(answer?.message ?? MEMBER_ROLES_WORDS.failed, "failed");
              return;
            }
          } else {
            await takeRole.take({ memberId: id, userId, roleId, roles });
          }
          remember(roleId, { on, after: lastKey.current });
        } catch (error) {
          remember(roleId, null);
          say.toast(say.failedLine(MEMBER_ROLES_WORDS.failed, error), "failed");
        }
      })
      .finally(() => mark(roleId, false));
  };

  return { rows, pending, toggle };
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
