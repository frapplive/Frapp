import { useMemo, useState } from "react";
import { isEveryoneRole, memberLabel } from "@repo/validation";
import { parseChapterRoles } from "./chapter-roles";
import {
  MEMBER_ROLES_WORDS,
  ROLE_HOLDER_WORDS,
  holderTakeable,
  useTakeRole,
} from "./member-roles";
import type { TieredRole } from "./role-tiers";
import { ROLES_PAGE_WORDS, type RolesPageData } from "./roles-page";
import { roleRowValue, type RolesFailed } from "./roles-view-model";
import type { SaysToasts } from "./use-failure-line";

/** One member who holds the role, as the list of them shows them. */
export type RoleHolder = {
  userId: string;
  name: string;
  /** Remove's label: "Remove Sam from Treasurer". */
  removeLabel: string;
  /** Takes the role from them, or `null` for a viewer who may not. */
  take: (() => void) | null;
  /** Their Remove is on its way. */
  taking: boolean;
};

/**
 * Who holds a role: what its Held by row says, on web and the phone
 * (`role-plate.tsx`), and the members it opens on, A to Z, each with Remove
 * for an officer who may take it from them (#7898 row 1): the role is theirs to change
 * (`writable`), isn't Everyone or the President's, and the member sits
 * within their reach by the rank rules (`holderTakeable`; the API checks
 * both again). It is taken from a fresh read of their roles (`useTakeRole`).
 * Giving it back undoes it, so it isn't asked first; a toast says it's done.
 * The Everyone role is every member's, so it lists nobody.
 */
export function useRoleHolders(
  data: RolesPageData,
  role: TieredRole,
  {
    writable,
    failed,
    toast,
  }: {
    /** The viewer may change this role, and is online (`useRoleView`). */
    writable: boolean;
    failed: RolesFailed;
    toast: SaysToasts["toast"];
  },
): { value: string; list: RoleHolder[] } {
  const { reach, roles, tiers, canManage, rolesQuery, membersQuery } = data;
  const takeRole = useTakeRole();
  const [taking, setTaking] = useState<ReadonlySet<string>>(new Set());
  const holders = useMemo(
    () =>
      (membersQuery.data ?? [])
        .filter((member) => (member.role_ids ?? []).includes(role.id))
        .map((member) => ({
          member,
          name: memberLabel(member.display_name, member.user_id),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [membersQuery.data, role.id],
  );
  const take = (id: string, userId: string, name: string) => {
    if (!id || taking.has(id)) return;
    setTaking((prev) => new Set(prev).add(id));
    takeRole
      .take({
        memberId: id,
        userId,
        roleId: role.id,
        roles: parseChapterRoles(rolesQuery.data),
      })
      .then(
        () =>
          toast({
            line: ROLE_HOLDER_WORDS.removed(name, role.name),
            track: "roles-role: removed",
          }),
        (error: unknown) => failed(MEMBER_ROLES_WORDS.failed, error),
      )
      .finally(() =>
        setTaking((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        }),
      );
  };
  const everyone = isEveryoneRole(role);
  const list = holders.map(({ member, name }) => ({
    userId: member.user_id,
    name,
    removeLabel: ROLE_HOLDER_WORDS.remove(name, role.name),
    take: holderTakeable({
      writable,
      canManage,
      reach,
      role,
      roles,
      tiers,
      member,
    })
      ? () => take(member.id, member.user_id, name)
      : null,
    taking: taking.has(member.id),
  }));
  return {
    value: everyone ? ROLES_PAGE_WORDS.everyone : roleRowValue(data, role.id),
    list: everyone ? [] : list,
  };
}
