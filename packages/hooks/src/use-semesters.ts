"use client";

import {
  useQuery,
  useMutation,
  useQueryClient,
  queryOptions,
} from "@tanstack/react-query";
import { useServesChapterFeatures } from "./tenant-kind";
import { useFrappClient, type FrappClient } from "./use-frapp-client";
import { invalidatePointReads } from "./use-points";

/**
 * `GET /v1/semesters` declares no OpenAPI response schema, so
 * openapi-typescript emits `never` for its body and `useSemesters()`'s `data`
 * is untyped at the wire. This is the one hand-maintained mirror of the
 * `semester_archives` row shape — import it rather than re-declaring it (web
 * previously had two identical copies, in the Points page and Settings).
 */
export type SemesterArchive = {
  id: string;
  label: string;
  start_date: string;
  end_date: string;
  created_at: string;
};

/** The read useSemesters makes, for a screen that loads it ahead (#7605). */
export function semestersQuery(client: FrappClient) {
  return queryOptions({
    queryKey: ["semesters"],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/semesters", { signal });
      if (error) throw error;
      return data;
    },
    staleTime: 300_000,
  });
}

/** The chapter's past semesters. A council has none, so it never asks. */
export function useSemesters() {
  const client = useFrappClient();
  const servesChapter = useServesChapterFeatures();
  return useQuery({
    ...semestersQuery(client),
    enabled: servesChapter,
  });
}

export function useSemesterRollover() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["semesters", "semester-rollover"],
    mutationFn: async (body: {
      label: string;
      start_date: string;
      end_date: string;
      /**
       * Bulk-promote the chapter's New Members to Member alongside the archive.
       * Optional here and defaulted below; the API treats an absent flag as
       * false, and the generated SDK type is non-optional only because
       * openapi-typescript drops `?` from any property carrying a `default`.
       */
      promote_new_members?: boolean;
    }) => {
      const { data, error } = await client.POST(
        "/v1/chapters/current/rollover",
        {
          body: {
            ...body,
            promote_new_members: body.promote_new_members ?? false,
          },
        },
      );
      if (error) throw error;
      return data;
    },
    // Returned, so `mutateAsync` settles once the archives are read again:
    // Chapter settings' Semester page goes back to its list after a rollover
    // and must show the new archive and the month's limit, not the old list.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["semesters"] }),
        queryClient.invalidateQueries({ queryKey: ["chapters"] }),
        // Promotion rewrites members.role_ids across the chapter, so any
        // cached roster or permission-derived view is stale once this
        // succeeds.
        queryClient.invalidateQueries({ queryKey: ["members"] }),
        // "This semester" totals are measured from the latest archive, which
        // the rollover just wrote.
        invalidatePointReads(queryClient),
      ]),
  });
}
