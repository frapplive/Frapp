import { useMemo } from "react";
import * as hooks from "@repo/hooks";
import type { WhoDirectoryRead } from "@repo/hooks/use-who-directory";
import { buildWhoDirectory } from "@repo/hooks/task-who-picker";
import { followerChoices } from "@repo/hooks/task-follower-choices";

/**
 * `useWhoDirectory` read over the `@repo/hooks` barrel, for a spec that stubs
 * the chapter's reads there (`useMembers`, `useRoles`, `useRoleTiers`,
 * `useGroups`, `useCurrentUser`). The shared hook (#5502) imports those from
 * their own modules, which a barrel stub doesn't reach, so such a spec routes
 * it here:
 *
 *     vi.mock("@repo/hooks/use-who-directory", () => import("@/tests/who-directory"));
 *
 * The roster fallback isn't stubbed in those specs; the shared hook's own
 * spec covers it.
 */
export function useWhoDirectory(
  options: { groups?: boolean; enabled?: boolean } = {},
): WhoDirectoryRead {
  const enabled = options.enabled ?? true;
  const withSets = (options.groups ?? true) && enabled;
  const members = hooks.useMembers({ enabled });
  const roles = hooks.useRoles({ enabled: withSets });
  const tiers = hooks.useRoleTiers();
  const groups = hooks.useGroups({ enabled: withSets });
  const viewer = hooks.useCurrentUser();
  const viewerUserId = (viewer.data as { id?: string } | undefined)?.id ?? null;
  const directory = useMemo(
    () =>
      buildWhoDirectory({
        members: members.data ?? null,
        roles: withSets ? roles.data : undefined,
        tiers: withSets ? tiers.data : undefined,
        groups: withSets ? (groups.data ?? null) : null,
        viewerUserId,
      }),
    [members.data, roles.data, tiers.data, groups.data, viewerUserId, withSets],
  );
  const followers = useMemo(
    () =>
      withSets
        ? followerChoices(directory, {
            roles: roles.data,
            groups: groups.data ?? null,
          })
        : [],
    [withSets, directory, roles.data, groups.data],
  );
  return {
    directory,
    people: members.data
      ? "ready"
      : members.isError
        ? "error"
        : "loading",
    sets: roles.data && members.data ? "ready" : "loading",
    followers,
    retry: () => void members.refetch?.(),
  };
}
