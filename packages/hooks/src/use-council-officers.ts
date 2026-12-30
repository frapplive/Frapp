"use client";

import { useMemo, useState } from "react";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  COUNCIL_JOBS,
  COUNCIL_OFFICERS_WORDS as WORDS,
  can,
  joinNames,
  type CouncilJob,
  type CouncilLinkSide,
} from "@repo/validation";
import {
  councilJobAnswer,
  councilJobMatches,
  officersOfJob,
  withCouncilJobAnswer,
  type ChapterCouncilMatches,
  type CouncilChapterOfficers,
  type MatchCouncilJobInput,
  type MyCouncilEmail,
} from "./council-officers";
import { councilVisitKeys } from "./use-council-visits";
import { needsYouKeys } from "./needs-you";
import { failureLine } from "./error-copy";
import { onFirstTry } from "./first-try";
import type { Tell } from "./use-failure-line";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { KEPT_WHILE_OPEN } from "./warm-reads";
import { useMyPermissions } from "./use-user";

/**
 * The reads and writes behind a council's Officers list (#8921). Keyed by the
 * active space, so a switch never shows another's people.
 */
export const councilOfficerKeys = {
  /** Of a council: who does each job in its chapters. */
  list: (councilId: string | null) =>
    ["council-officers", councilId, "list"] as const,
  /** Of a chapter: which of its roles do each job. */
  matches: (chapterId: string | null) =>
    ["council-officers", chapterId, "matches"] as const,
  /** Of a member: whether their council gets their email. */
  mine: (chapterId: string | null) =>
    ["council-officers", chapterId, "mine"] as const,
};

/**
 * After a link between a chapter and a council changed. The council's list is
 * reset, not refreshed, so a chapter that left can't show while it reads.
 */
export function refreshCouncilOfficers(
  queryClient: QueryClient,
  side: CouncilLinkSide,
  spaceId: string | null,
): void {
  if (side === "council") {
    void queryClient.resetQueries({
      queryKey: councilOfficerKeys.list(spaceId),
    });
    return;
  }
  for (const queryKey of [
    councilOfficerKeys.matches(spaceId),
    councilOfficerKeys.mine(spaceId),
  ]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/** The read useCouncilOfficers makes, for a screen that loads it ahead. */
export function councilOfficersQuery(
  client: FrappClient,
  councilId: string | null,
) {
  return queryOptions({
    queryKey: councilOfficerKeys.list(councilId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council/officers", {
        signal,
      });
      if (error) throw error;
      return (data ?? []) as CouncilChapterOfficers[];
    },
    staleTime: 30_000,
    gcTime: KEPT_WHILE_OPEN,
  });
}

/** Every job at once, so changing the job shown reads nothing. */
export function useCouncilOfficers({ enabled = true } = {}) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    ...councilOfficersQuery(client, councilId),
    enabled: enabled && !!councilId,
  });
}

/** The Officers list as the page draws it: one job at a time. */
export function useCouncilOfficerList(options: { enabled: boolean }) {
  const query = useCouncilOfficers(options);
  const [job, setJob] = useState<CouncilJob>(COUNCIL_JOBS[0]);
  const { data } = query;
  const { people, gaps, emails } = useMemo(
    () => officersOfJob(data ?? [], job),
    [data, job],
  );
  return {
    query,
    job,
    setJob,
    people,
    gaps,
    emails: { ...emails, coming: query.isPending },
    /** The council has no chapter yet. */
    empty: data?.length === 0,
  };
}

/**
 * The chapter's answers, and saving one as it is ticked. Presses can come
 * faster than the server answers: they are sent in order, each drawn at once,
 * and the last to land has the final say.
 */
export function useCouncilMatches(say: Tell, { enabled = true } = {}) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const query = useQuery({
    queryKey: councilOfficerKeys.matches(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/chapter/council-officers", {
        signal,
      });
      if (error) throw error;
      return data as ChapterCouncilMatches;
    },
    enabled: enabled && !!chapterId,
    staleTime: 30_000,
  });
  const save = useMutation({
    mutationKey: ["council-officers", "match", chapterId],
    scope: { id: `council-officers:${chapterId}` },
    mutationFn: async (body: MatchCouncilJobInput) => {
      const { data, error } = await client.PUT("/v1/chapter/council-officers", {
        body,
      });
      if (error) throw error;
      return data as ChapterCouncilMatches;
    },
    onMutate: async (body) => {
      const queryKey = councilOfficerKeys.matches(chapterId);
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<ChapterCouncilMatches>(queryKey, (old) =>
        old ? withCouncilJobAnswer(old, body) : old,
      );
      return { queryKey, chapterId };
    },
    onError: (error) => say(failureLine(error, WORDS.matchFailed), "failed"),
    onSettled: (data, _error, _body, context) => {
      if (
        !context ||
        queryClient.isMutating({
          mutationKey: ["council-officers", "match", chapterId],
        }) > 1
      )
        return;
      if (data) queryClient.setQueryData(context.queryKey, data);
      else {
        void queryClient.invalidateQueries({ queryKey: context.queryKey });
      }
      if (!context.chapterId) return;
      void queryClient.invalidateQueries({
        queryKey: needsYouKeys.chapter(context.chapterId),
      });
      // Who does a job decides who has an email to share.
      void queryClient.invalidateQueries({
        queryKey: councilOfficerKeys.mine(context.chapterId),
      });
      // And who fills it at the council's events.
      void queryClient.invalidateQueries({ queryKey: councilVisitKeys });
    },
  });
  const { data } = query;
  const granted = useMyPermissions().data?.permissions as string[] | undefined;
  return {
    query,
    /** Whether they may answer. A chat only chapter still can (#8877). */
    answers: can("chapter-config:manage", granted ?? []),
    jobs: useMemo(() => (data ? councilJobMatches(data) : []), [data]),
    /** Whether anyone reads these: a council, or officers at other chapters. */
    read: Boolean(data?.school),
    /** The heading, by who reads them. */
    title:
      data?.councils.length === 0 ? WORDS.matchTitleAlone : WORDS.matchTitle,
    toggle: (job: CouncilJob, value: string) => {
      const entry = queryClient
        .getQueryData<ChapterCouncilMatches>(
          councilOfficerKeys.matches(chapterId),
        )
        ?.jobs.find((candidate) => candidate.job === job);
      if (entry) save.mutate(councilJobAnswer(entry, value));
    },
  };
}

function useMyCouncilEmail() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: councilOfficerKeys.mine(chapterId),
    queryFn: async ({ signal }) => {
      const { data: mine, error } = await client.GET(
        "/v1/chapter/council-officers/me",
        { signal },
      );
      if (error) throw error;
      return mine as MyCouncilEmail;
    },
    enabled: !!chapterId,
    staleTime: 30_000,
  });
}

/**
 * Whether the switch may still come, so what stands under it waits: most
 * members never have one, so no bar holds its place.
 */
export const useCouncilEmailComing = () => onFirstTry(useMyCouncilEmail());

/**
 * An officer's own switch, in Settings › Account: null for everyone whose
 * email no council gets, and `failed` when that couldn't be read.
 */
export function useCouncilEmailSwitch(say: Tell) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const query = useMyCouncilEmail();
  const share = useMutation({
    mutationKey: ["council-officers", "share-email"],
    mutationFn: async (shared: boolean) => {
      const { data: mine, error } = await client.PUT(
        "/v1/chapter/council-officers/me",
        { body: { shared } },
      );
      if (error) throw error;
      return mine as MyCouncilEmail;
    },
    onMutate: async (shared) => {
      const queryKey = councilOfficerKeys.mine(chapterId);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<MyCouncilEmail>(queryKey);
      if (previous) {
        queryClient.setQueryData(queryKey, { ...previous, shared });
      }
      return { queryKey, previous };
    },
    onSuccess: (mine, _shared, { queryKey }) =>
      queryClient.setQueryData(queryKey, mine),
    onError: (error, _shared, context) => {
      if (context) queryClient.setQueryData(context.queryKey, context.previous);
      say(failureLine(error, WORDS.shareFailed), "failed");
    },
  });
  const { data } = query;
  if (query.isError && !data) {
    return {
      failed: true as const,
      error: query.error,
      retry: () => void query.refetch(),
      retrying: query.isFetching,
    };
  }
  if (!data?.councils.length) return null;
  return {
    failed: false as const,
    label: WORDS.share(joinNames(data.councils.map(({ name }) => name))),
    shared: data.shared,
    pending: share.isPending,
    set: (shared: boolean) => share.mutate(shared),
  };
}
