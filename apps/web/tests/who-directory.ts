import { vi } from "vitest";
import * as hooks from "@repo/hooks";
import type { WhoDirectoryRead } from "@repo/hooks/use-who-directory";

// The real module, not the mock this file stands in for: a plain import of
// it would wait on that mock, and so on itself.
const { useWhoDirectoryOf } = await vi.importActual<
  typeof import("@repo/hooks/use-who-directory")
>("@repo/hooks/use-who-directory");

/** No roster in these specs: a failed members read reads as failed. */
const NO_ROSTER = { data: null, isError: true, refetch: () => undefined };

/**
 * `useWhoDirectory` over the `@repo/hooks` barrel, for a spec that stubs the
 * chapter's reads there (`useMembers`, `useRoles`, `useRoleTiers`,
 * `useGroups`, `useCurrentUser`). The shared hook (#5502) imports those from
 * their own modules, which a barrel stub doesn't reach, so such a spec routes
 * it here:
 *
 *     vi.mock("@repo/hooks/use-who-directory", () => import("@/tests/who-directory"));
 *
 * Only the reads are swapped: the states and the directory come from the
 * shared `useWhoDirectoryOf`, so the picker reads as it does in the app. The
 * roster fallback is covered by the shared hook's own spec.
 */
export function useWhoDirectory(
  options: { groups?: boolean; enabled?: boolean } = {},
): WhoDirectoryRead {
  const enabled = options.enabled ?? true;
  const withSets = (options.groups ?? true) && enabled;
  const viewer = hooks.useCurrentUser();
  return useWhoDirectoryOf({
    members: hooks.useMembers({ enabled }),
    roster: NO_ROSTER,
    roles: hooks.useRoles({ enabled: withSets }),
    tiers: hooks.useRoleTiers({ enabled: withSets }),
    groups: hooks.useGroups({ enabled: withSets }),
    viewerUserId: (viewer.data as { id?: string } | undefined)?.id ?? null,
    withSets,
  });
}

