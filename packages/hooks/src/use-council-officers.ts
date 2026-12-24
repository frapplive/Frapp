"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  COUNCIL_JOBS,
  COUNCIL_OFFICERS_WORDS as WORDS,
  joinNames,
  type CouncilJob,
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
import { needsYouKeys } from "./needs-you";
import { failureLine } from "./error-copy";
import type { Tell } from "./use-failure-line";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * The reads and writes behind a council's Officers list (#8921). Keyed by the
 * active space, so a switch never shows another's people.
 */
const keys = {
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

/** Every job at once, so changing the job shown reads nothing. */
export function useCouncilOfficers({ enabled = true } = {}) {
  const client = useFrappClient();
  const councilId = useActiveChapterId();
  return useQuery({
    queryKey: keys.list(councilId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council/officers", {
        signal,
      });
      if (error) throw error;
      return (data ?? []) as CouncilChapterOfficers[];
    },
    enabled: enabled && !!councilId,
    staleTime: 30_000,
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
    queryKey: keys.matches(chapterId),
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
      const queryKey = keys.matches(chapterId);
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
        queryKey: keys.mine(context.chapterId),
      });
    },
  });
  const { data } = query;
  return {
    query,
    jobs: useMemo(() => (data ? councilJobMatches(data) : []), [data]),
    /** Whether a council reads these at all. */
    read: (data?.councils.length ?? 0) > 0,
    toggle: (job: CouncilJob, value: string) => {
      const entry = queryClient
        .getQueryData<ChapterCouncilMatches>(keys.matches(chapterId))
        ?.jobs.find((candidate) => candidate.job === job);
      if (entry) save.mutate(councilJobAnswer(entry, value));
    },
  };
}

/**
 * An officer's own switch, in Settings › Account: null for everyone whose
 * email no council gets.
 */
export function useCouncilEmailSwitch(say: Tell) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const { data } = useQuery({
    queryKey: keys.mine(chapterId),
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
      const queryKey = keys.mine(chapterId);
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
  if (!data?.councils.length) return null;
  return {
    label: WORDS.share(joinNames(data.councils.map(({ name }) => name))),
    shared: data.shared,
    pending: share.isPending,
    set: (shared: boolean) => share.mutate(shared),
  };
}
