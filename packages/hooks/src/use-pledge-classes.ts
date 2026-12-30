"use client";

import {
  useMutation,
  useQuery,
  useQueryClient,
  queryOptions,
} from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { useServesChapterFeatures } from "./tenant-kind";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { KEPT_WHILE_OPEN } from "./warm-reads";

/** One of the chapter's pledge classes, as `GET /v1/pledge-classes` serves it. */
export type PledgeClass = components["schemas"]["PledgeClassDto"];

/** One member's class and order number, as `PUT /v1/pledge-classes/assignments` takes it. */
export type PledgeClassAssignment =
  components["schemas"]["PledgeClassAssignmentDto"];

const pledgeClassesKey = (chapterId: string | null | undefined) =>
  ["pledge-classes", chapterId] as const;

/** The read usePledgeClasses makes, for a screen that loads it ahead (#7605). */
export function pledgeClassesQuery(
  client: FrappClient,
  chapterId: string | null,
) {
  return queryOptions({
    queryKey: pledgeClassesKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/pledge-classes", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
    gcTime: KEPT_WHILE_OPEN,
  });
}

/**
 * The chapter's pledge classes, oldest first (`spec/behavior/members.md`
 * § Pledge class and order number). The order is the chapter's own, so a
 * caller never re-sorts it. Needs `members:view`, like the Directory. A
 * council has none, so it never asks.
 */
export function usePledgeClasses(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const servesChapter = useServesChapterFeatures();
  return useQuery({
    ...pledgeClassesQuery(client, chapterId),
    enabled: (options?.enabled ?? true) && !!chapterId && servesChapter,
  });
}

/** Add a class at the end of the chapter's list. Needs `members:order` (#6529). */
export function useCreatePledgeClass() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["pledge-classes", "create"],
    mutationFn: async (name: string) => {
      const { data, error } = await client.POST("/v1/pledge-classes", {
        body: { name },
      });
      if (error) throw error;
      return data;
    },
    // Returned, so `mutateAsync` settles after the list is re-read and a
    // caller never draws the old list for a frame after a success.
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: pledgeClassesKey(chapterId) }),
  });
}

export function useRenamePledgeClass() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["pledge-classes", "rename"],
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { data, error } = await client.PATCH("/v1/pledge-classes/{id}", {
        params: { path: { id } },
        body: { name },
      });
      if (error) throw error;
      return data;
    },
    // Returned, so `mutateAsync` settles after the list is re-read and a
    // caller never draws the old list for a frame after a success.
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: pledgeClassesKey(chapterId) }),
  });
}

/**
 * Set the order of the chapter's classes: every class id, oldest first. The
 * API refuses a list that is not exactly the chapter's current classes (409),
 * so the list is re-read after a failure as well as a success: a stale editor
 * then shows what the chapter really has. `mutateAsync` settles after that
 * re-read.
 */
export function useReorderPledgeClasses() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["pledge-classes", "reorder"],
    mutationFn: async (ids: string[]) => {
      const { data, error } = await client.PUT("/v1/pledge-classes/order", {
        body: { ids },
      });
      if (error) throw error;
      return data;
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: pledgeClassesKey(chapterId) }),
  });
}

/**
 * Delete a class. Its members keep their order number and lose the class, so
 * the member reads are refreshed too.
 */
export function useDeletePledgeClass() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["pledge-classes", "delete"],
    mutationFn: async (id: string) => {
      const { error } = await client.DELETE("/v1/pledge-classes/{id}", {
        params: { path: { id } },
      });
      if (error) throw error;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: pledgeClassesKey(chapterId),
        }),
        queryClient.invalidateQueries({ queryKey: ["members", chapterId] }),
        // `GET /v1/alumni` carries the same two fields.
        queryClient.invalidateQueries({ queryKey: ["alumni", chapterId] }),
      ]),
  });
}

/**
 * Set the class of one member or many. Members not listed are untouched, and
 * the API writes all of them or none. The `order_number` sent is ignored
 * since #6529: each member keeps theirs, and the order is set by drag
 * (`useSetFraternalOrder`).
 */
export function useAssignPledgeClasses() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["pledge-classes", "assign"],
    mutationFn: async (assignments: PledgeClassAssignment[]) => {
      const { data, error } = await client.PUT(
        "/v1/pledge-classes/assignments",
        { body: { assignments } },
      );
      if (error) throw error;
      return data;
    },
    // Returned, so the caller's read view shows the saved values, not the
    // cached ones, when `mutateAsync` settles.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["members", chapterId] }),
        // `GET /v1/alumni` carries the same two fields.
        queryClient.invalidateQueries({ queryKey: ["alumni", chapterId] }),
      ]),
  });
}

/** The members' cache entry the order view draws from (`useMembers`). */
type MembersCache = { id: string; pledge_class_id?: string | null }[];

/**
 * Write the fraternal order of the classes one drop touched (#6529,
 * `fraternalDrop` builds the lists). Needs `members:order`.
 *
 * Optimistic: `places` (each listed member's new class and place) is drawn at
 * once, so a drop never springs back while it saves. A refusal (409 when
 * someone else changed the class since it was read, or anything else) puts
 * the cache back and re-reads, so the view shows what the chapter really has.
 * Undo is the same call with the lists as they were.
 */
export function useSetFraternalOrder() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const membersKey = ["members", chapterId] as const;
  return useMutation({
    mutationKey: ["pledge-classes", "members-order"],
    mutationFn: async ({
      classes,
    }: {
      classes: { id: string; member_ids: string[] }[];
      places?: ReadonlyMap<
        string,
        { pledge_class_id: string; fraternal_position: number }
      >;
    }) => {
      const { data, error } = await client.PUT(
        "/v1/pledge-classes/members-order",
        { body: { classes } },
      );
      if (error) throw error;
      return data;
    },
    onMutate: async ({ places }) => {
      await queryClient.cancelQueries({ queryKey: membersKey, exact: true });
      const previous = queryClient.getQueryData<MembersCache>(membersKey);
      if (previous && places) {
        queryClient.setQueryData<MembersCache>(membersKey, (current) =>
          (current ?? previous).map((member) => {
            const place = places.get(member.id);
            return place ? { ...member, ...place } : member;
          }),
        );
      }
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(membersKey, context.previous);
      }
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["members", chapterId] }),
        queryClient.invalidateQueries({ queryKey: ["alumni", chapterId] }),
      ]),
  });
}
