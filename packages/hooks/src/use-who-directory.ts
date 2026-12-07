import { useMemo } from "react";
import { useGroups } from "./use-groups";
import { useChapterRoster, useMembers } from "./use-members";
import { useRoleTiers } from "./use-role-tiers";
import { useRoles } from "./use-roles";
import { useViewerUserId } from "./use-user";
import { followerChoices, type FollowerChoice } from "./task-follower-choices";
import { buildWhoDirectory, type WhoDirectory } from "./task-who-picker";

/** Where a part of the directory stands, for the picker's empty lines. */
export type WhoReadState = "loading" | "ready" | "error";

export interface WhoDirectoryRead {
  directory: WhoDirectory;
  /** The people tab: the members read, or the roster standing in for it. */
  people: WhoReadState;
  /** The roles and groups tab. */
  sets: WhoReadState;
  /**
   * The tiers, roles and groups the viewer is in, which a task they make
   * or edit can be from (#5473, `followerChoices`); empty without `groups`.
   */
  followers: FollowerChoice[];
  /** Reads the people again after both their reads failed. */
  retry: () => void;
}

/**
 * The chapter as the Who picker draws it (`./task-who-picker`), one hook for
 * web and the phone (#5502): active members with their roles
 * (`GET /v1/members`, which says who is alumni and who holds what; the
 * display-only roster can't), the roles in their tiers, and the chapter's
 * groups. A task officer holds `members:view`, which these reads need. The
 * roster stands in for the people while the members read is out, so one
 * person can still be picked.
 *
 * `groups` is off for a picker of one person, which never shows roles or
 * groups. `enabled` is off where nothing is drawn yet (a closed picker with
 * no pick), so a page of task rows doesn't read the whole chapter.
 */
export function useWhoDirectory(
  options: { groups?: boolean; enabled?: boolean } = {},
): WhoDirectoryRead {
  const enabled = options.enabled ?? true;
  const withSets = (options.groups ?? true) && enabled;
  const viewerUserId = useViewerUserId();
  const membersQuery = useMembers({ enabled });
  const rosterQuery = useChapterRoster({ enabled });
  const rolesQuery = useRoles({ enabled: withSets });
  const tiersQuery = useRoleTiers();
  const groupsQuery = useGroups({ enabled: withSets });

  const directory = useMemo(
    () =>
      buildWhoDirectory({
        members: membersQuery.data ?? null,
        roster: rosterQuery.data ?? null,
        roles: withSets ? rolesQuery.data : undefined,
        tiers: withSets ? tiersQuery.data : undefined,
        groups: withSets ? (groupsQuery.data ?? null) : null,
        viewerUserId,
      }),
    [
      membersQuery.data,
      rosterQuery.data,
      rolesQuery.data,
      tiersQuery.data,
      groupsQuery.data,
      viewerUserId,
      withSets,
    ],
  );

  const followers = useMemo(
    () =>
      withSets
        ? followerChoices(directory, {
            roles: rolesQuery.data,
            groups: groupsQuery.data ?? null,
          })
        : [],
    [withSets, directory, rolesQuery.data, groupsQuery.data],
  );

  const people: WhoReadState =
    membersQuery.data || rosterQuery.data
      ? "ready"
      : membersQuery.isError && rosterQuery.isError
        ? "error"
        : "loading";
  const sets: WhoReadState =
    rolesQuery.data && membersQuery.data
      ? "ready"
      : rolesQuery.isError || membersQuery.isError
        ? "error"
        : "loading";

  const refetchMembers = membersQuery.refetch;
  const refetchRoster = rosterQuery.refetch;
  const retry = useMemo(
    () => () => {
      void refetchMembers();
      void refetchRoster();
    },
    [refetchMembers, refetchRoster],
  );

  return { directory, people, sets, followers, retry };
}
