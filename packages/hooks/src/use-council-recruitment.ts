"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatPhone } from "@repo/formatting";
import {
  COUNCIL_RECRUITMENT_OFF_CODE,
  COUNCIL_SEASON_EXISTS_CODE,
} from "@repo/validation";
import {
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  councilCompare,
  councilSeasonBody,
  councilSeasonChanges,
  councilSeasonDraft,
  councilSeasonProblem,
  EMPTY_SEASON_DRAFT,
  type CouncilDuplicatePair,
  type CouncilMasterList,
  type CouncilRecruitmentCounts,
  type CouncilSeason,
  type CouncilSeasonDraft,
} from "./council-recruitment";
import { errorCopy } from "./error-copy";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useFieldFailure, type Tell } from "./use-failure-line";

/**
 * A council's Recruitment reads and writes (#8788). The list is one read, and
 * each read writes one access-log row per person on it, so it is kept fresh
 * for a few minutes rather than read again on every focus; pull to refresh
 * and this page's own writes read it again.
 */
const councilRecruitmentKeys = {
  all: (councilId: string | null) =>
    ["council-recruitment", councilId] as const,
  list: (councilId: string | null, term: string | null) =>
    ["council-recruitment", councilId, "list", term] as const,
  counts: (councilId: string | null) =>
    ["council-recruitment", councilId, "counts"] as const,
  duplicates: (councilId: string | null) =>
    ["council-recruitment", councilId, "duplicates"] as const,
};

const FRESH_MS = 5 * 60_000;

/** The master list for a season, or for the one that matters now (`null`). */
export function useCouncilMasterList(
  term: string | null,
  options?: { enabled?: boolean },
) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    queryKey: councilRecruitmentKeys.list(councilId, term),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council/recruitment/pnms", {
        signal,
        params: { query: term === null ? {} : { term } },
      });
      if (error) throw error;
      return data as CouncilMasterList;
    },
    enabled: (options?.enabled ?? true) && !!councilId,
    staleTime: FRESH_MS,
    refetchOnWindowFocus: false,
  });
}

/**
 * What the season that matters now adds up to, for a page that names nobody:
 * unlike the list, it logs nobody as read.
 */
export function useCouncilRecruitmentCounts(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    queryKey: councilRecruitmentKeys.counts(councilId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/council/recruitment/counts",
        { signal },
      );
      if (error) throw error;
      return data as CouncilRecruitmentCounts;
    },
    enabled: (options?.enabled ?? true) && !!councilId,
  });
}

/**
 * The council's seasons from any list already read, for the menu while
 * another season loads or after it failed to.
 */
export function useCouncilKnownSeasons(): readonly CouncilSeason[] {
  const queryClient = useQueryClient();
  const councilId = useActiveChapterId();
  const lists = queryClient.getQueriesData<CouncilMasterList>({
    queryKey: [...councilRecruitmentKeys.all(councilId), "list"],
  });
  return lists.find(([, list]) => list)?.[1]?.seasons ?? [];
}

/** Pairs that may be one person (`council:recruitment_manage`). */
export function useCouncilDuplicates(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    queryKey: councilRecruitmentKeys.duplicates(councilId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/council/recruitment/duplicates",
        { signal },
      );
      if (error) throw error;
      return (data ?? []) as CouncilDuplicatePair[];
    },
    enabled: (options?.enabled ?? true) && !!councilId,
    staleTime: FRESH_MS,
    refetchOnWindowFocus: false,
  });
}

/** Whether a failed read says this council's type runs no recruitment. */
export function isCouncilRecruitmentOff(error: unknown): boolean {
  return (
    (error as { code?: string } | null)?.code === COUNCIL_RECRUITMENT_OFF_CODE
  );
}

/**
 * One candidate's phone number, asked for by a press and logged by the API.
 * Held only while their page is open, never in the query cache.
 */
export function useCouncilCandidatePhone(pnmId: string, tell: Tell) {
  const client = useFrappClient();
  const [phone, setPhone] = useState<string | null>(null);
  const read = useMutation({
    mutationKey: ["council-recruitment", "phone"],
    mutationFn: async () => {
      const { data, error } = await client.GET(
        "/v1/council/recruitment/pnms/{pnmId}/phone",
        { params: { path: { pnmId } } },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => setPhone(formatPhone(data.phone) ?? WORDS.noPhone),
    onError: (error) => tell(errorCopy(error, WORDS.phoneFailed), "failed"),
  });
  return { phone, pending: read.isPending, show: () => read.mutate() };
}

/**
 * New season and Edit dates: the draft, what still keeps it from being saved,
 * and the save. A name the council already used is said under the name.
 */
export function useCouncilSeasonForm({
  season,
  onSaved,
}: {
  /** The season being edited, or `null` for a new one. */
  season: CouncilSeason | null;
  onSaved: (season: CouncilSeason) => void;
}) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const councilId = useActiveChapterId();
  const start = season ? councilSeasonDraft(season) : EMPTY_SEASON_DRAFT;
  const [draft, setDraft] = useState<CouncilSeasonDraft>(start);
  const { error: nameProblem, failure, say, clear } = useFieldFailure();
  const save = useMutation({
    mutationKey: ["council-recruitment", "season"],
    mutationFn: async () => {
      const { data, error } = season
        ? await client.PATCH("/v1/council/recruitment/seasons/{term}", {
            params: { path: { term: season.term } },
            body: councilSeasonChanges(draft, start),
          })
        : await client.POST("/v1/council/recruitment/seasons", {
            body: councilSeasonBody(draft),
          });
      if (error) throw error;
      return data as CouncilSeason;
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({
        queryKey: councilRecruitmentKeys.all(councilId),
      });
      void queryClient.invalidateQueries({ queryKey: ["setup-checklist"] });
      onSaved(saved);
    },
    onError: (error) =>
      say(
        error,
        (error as { code?: string } | null)?.code === COUNCIL_SEASON_EXISTS_CODE
          ? "There's already a season with that name"
          : errorCopy(error, WORDS.seasonFailed),
        WORDS.seasonFailed,
      ),
  });
  const problem = councilSeasonProblem(draft);
  return {
    draft,
    set: (patch: Partial<CouncilSeasonDraft>) => {
      clear();
      setDraft((current) => ({ ...current, ...patch }));
    },
    changed: (Object.keys(draft) as (keyof CouncilSeasonDraft)[]).some(
      (key) => draft[key] !== start[key],
    ),
    nameProblem,
    failure,
    unmet: problem,
    pending: save.isPending,
    save: () => {
      if (problem === null && !save.isPending) save.mutate();
    },
  };
}

/**
 * Compare on the council's list: the first pair waiting, side by side, and
 * the two answers. Either answer moves on to the next pair, and the last one
 * closes it. The pair stays pending until the list is read again, so a second
 * press can't answer the pair that follows.
 */
export function useCouncilCompare({
  pairs,
  list,
  tell,
  onDone,
}: {
  pairs: readonly CouncilDuplicatePair[];
  list: Pick<CouncilMasterList, "candidates" | "chapters">;
  tell: Tell;
  onDone: () => void;
}) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const councilId = useActiveChapterId();
  const pair = pairs[0] ?? null;
  const settled = async () => {
    if (pairs.length <= 1) onDone();
    await queryClient.invalidateQueries({
      queryKey: councilRecruitmentKeys.all(councilId),
    });
  };
  const merge = useMutation({
    mutationKey: ["council-recruitment", "merge"],
    mutationFn: async (ids: { survivor_id: string; loser_id: string }) => {
      const { error } = await client.POST("/v1/council/recruitment/merges", {
        body: ids,
      });
      if (error) throw error;
    },
    onSuccess: settled,
    onError: (error) => tell(errorCopy(error, WORDS.mergeFailed), "failed"),
  });
  const different = useMutation({
    mutationKey: ["council-recruitment", "different"],
    mutationFn: async (ids: { a: string; b: string }) => {
      const { error } = await client.POST(
        "/v1/council/recruitment/duplicates/dismiss",
        { body: ids },
      );
      if (error) throw error;
    },
    onSuccess: settled,
    onError: (error) => tell(errorCopy(error, WORDS.differentFailed), "failed"),
  });
  const shown = pair ? councilCompare(pair, list) : null;
  const busy = merge.isPending || different.isPending;
  return {
    shown,
    busy,
    merge: {
      pending: merge.isPending,
      run: () => {
        if (!shown || busy) return;
        merge.mutate({
          survivor_id: shown.stays.id,
          loser_id: shown.goes.id,
        });
      },
    },
    different: {
      pending: different.isPending,
      run: () => {
        if (!pair || busy) return;
        different.mutate({ a: pair.a.id, b: pair.b.id });
      },
    },
  };
}
