"use client";

import { useMemo } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  queryOptions,
} from "@tanstack/react-query";
import { CLASS_MENTION_COPY } from "@repo/validation";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";

/**
 * Keyed under `["roles", chapterId, …]`, beside the roles and tiers that a
 * mention or a channel list names next to a group, so a role write's
 * `["roles", chapterId]` refresh re-reads these too.
 */
function groupsKey(chapterId: string | null | undefined) {
  return ["roles", chapterId, "groups"] as const;
}

/** The read useGroups makes, for a screen that loads it ahead (#7605). */
export function groupsQuery(client: FrappClient, chapterId: string | null) {
  return queryOptions({
    queryKey: groupsKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/groups", { signal });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });
}

/**
 * The groups Frapp keeps from member details, with who is in each: one per
 * pledge class, class year and major, left out while nobody is in them.
 * Needs `members:view`, like the Directory.
 *
 * Manual groups were removed (Paul, 2026-11-30, #6290): a role with no
 * permissions does the same job.
 */
export function useGroups(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...groupsQuery(client, chapterId),
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/**
 * Switch whether anyone can `@` a pledge class, class year or major
 * (`PATCH /v1/groups/{id}`, #6317), saved on the flip as a role's and a
 * tier's switch are. Needs `roles:manage`. Settles after the chapter's
 * roles, groups and mention list are re-read (all under `["roles",
 * chapterId]`), so the switch never flips back for a frame.
 */
export function useSetGroupMentionable() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["roles", "group-mentionable"],
    mutationFn: async ({
      id,
      mentionable,
    }: {
      id: string;
      mentionable: boolean;
    }) => {
      const { data, error } = await client.PATCH("/v1/groups/{id}", {
        params: { path: { id } },
        body: { mentionable },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["roles", chapterId] }),
  });
}

/**
 * The groups of one kind with someone in them, in the API's order (class
 * years by year, majors by name): the Directory's Major filter and the
 * settings lists of class years and majors (#6317).
 */
export function groupsOfKind<
  G extends { kind: string; member_ids: readonly string[] },
>(
  groups: readonly G[] | null | undefined,
  kind: "pledge_class" | "class_year" | "major",
): G[] {
  return (groups ?? []).filter(
    (group) => group.kind === kind && group.member_ids.length > 0,
  );
}

/**
 * A pledge class's own group, with someone in it: what its @mention switch
 * flips (#6317). `undefined` while the groups load, or for a class nobody is
 * in yet (there is no one to ping).
 */
export function pledgeClassGroup<
  G extends {
    kind: string;
    member_ids: readonly string[];
    pledge_class_id?: string | null;
  },
>(
  groups: readonly G[] | null | undefined,
  pledgeClassId: string,
): G | undefined {
  return groupsOfKind(groups, "pledge_class").find(
    (group) => group.pledge_class_id === pledgeClassId,
  );
}

/**
 * The Class years and Majors lists under the pledge classes on web and the
 * phone (#6317), each with its heading, in that order; a list nobody is in
 * is left out, so a chapter with neither gets an empty array.
 */
export function classMentionLists<
  G extends { kind: string; member_ids: readonly string[] },
>(
  groups: readonly G[] | null | undefined,
): { key: "class-years" | "majors"; heading: string; groups: G[] }[] {
  return [
    {
      key: "class-years" as const,
      heading: CLASS_MENTION_COPY.classYearsHeading,
      groups: groupsOfKind(groups, "class_year"),
    },
    {
      key: "majors" as const,
      heading: CLASS_MENTION_COPY.majorsHeading,
      groups: groupsOfKind(groups, "major"),
    },
  ].filter((list) => list.groups.length > 0);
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
