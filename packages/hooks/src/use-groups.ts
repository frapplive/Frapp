"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/** One of the chapter's groups (#4076), as `GET /v1/groups` serves it. */
export type ChapterGroup = components["schemas"]["ChapterGroupDto"];

/**
 * Keyed under `["roles", chapterId, …]`, beside the roles and tiers that a
 * mention or a channel list names next to a group, so a role write's
 * `["roles", chapterId]` refresh re-reads these too.
 */
function groupsKey(chapterId: string | null | undefined) {
  return ["roles", chapterId, "groups"] as const;
}

/**
 * The groups Frapp keeps from member details, with who is in each: one per
 * pledge class, class year and major, left out while nobody is in them.
 * Needs `members:view`, like the Directory.
 *
 * Manual groups are gone (Paul, 2026-11-30, #6290): a role with no
 * permissions does the same job. The API serves none since #6293; an older
 * API's are dropped here, so no picker or profile offers one.
 */
export function useGroups(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: groupsKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/groups", { signal });
      if (error) throw error;
      return data;
    },
    select: (data) => data.filter((group) => group.kind !== "manual"),
    staleTime: 60_000,
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/**
 * The majors the chapter's members have now, as each major's group is named
 * (the spelling most of its members use, #5778): what the profile's Major
 * field suggests, so a member joins an existing major's group rather than
 * starting a near twin. Empty while the groups load, or for a member who
 * can't read them.
 */
export function useChapterMajors(options?: { enabled?: boolean }): string[] {
  const groups = useGroups(options);
  return useMemo(
    () =>
      (groups.data ?? [])
        .filter(
          (group) => group.kind === "major" && group.member_ids.length > 0,
        )
        .map((group) => group.name),
    [groups.data],
  );
}
