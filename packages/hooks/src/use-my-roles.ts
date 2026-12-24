"use client";

import { can, leftOutOf, type RoleArea } from "@repo/validation";
import { parseChapterRoles } from "./chapter-roles";
import { useActiveChapterId } from "./use-frapp-client";
import { useListChapters } from "./use-chapters";
import { useRoles } from "./use-roles";
import { usePermissionList } from "./use-user";

/**
 * The chapter's roles, and the ids of those the viewer holds. Theirs come from
 * their membership summary (`GET /v1/chapters`), which every member can read;
 * the roles list needs `members:view`, so it is read only for a viewer who
 * holds that rather than sending a read the API always refuses.
 */
export function useMyRoles() {
  const chapterId = useActiveChapterId();
  const canListRoles = can("members:view", usePermissionList());
  const rolesQuery = useRoles({ enabled: canListRoles });
  const chaptersQuery = useListChapters();
  const heldRoleIds = chaptersQuery.data?.find(
    (membership) => membership.chapter_id === chapterId,
  )?.role_ids;
  return { rolesQuery, chaptersQuery, heldRoleIds };
}

/**
 * Whether what is for everyone in `area` includes the viewer, by their roles'
 * switches (`leftOutOf`, #8816). `true` until both reads are in, as a module
 * nobody has read yet counts as on: the server still refuses.
 */
export function useIncludesMe(area: RoleArea): boolean {
  const { rolesQuery, heldRoleIds } = useMyRoles();
  if (!rolesQuery.data || !heldRoleIds) return true;
  return (
    leftOutOf(parseChapterRoles(rolesQuery.data), area, heldRoleIds) === null
  );
}
