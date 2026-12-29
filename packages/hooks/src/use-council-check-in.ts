"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { codeOf } from "@repo/api-sdk";
import {
  COUNCIL_CHECK_IN_REFUSAL,
  COUNCIL_EVENT_REFUSAL,
} from "@repo/validation";
import {
  COUNCIL_CHECK_IN_WORDS as WORDS,
  councilCheckInUnmet,
  councilScreenPollMs,
  councilScreenState,
  NEW_COUNCIL_CHECK_IN,
  NO_COUNCIL_ROLE,
  type CouncilCheckInDone,
  type CouncilCheckInDraft,
  type CouncilCheckInHere,
  type CouncilCheckInStart,
  type CouncilScreen,
} from "./council-check-in";
import { canTryAgain, failureLine } from "./error-copy";
import { councilVisitKeys } from "./use-council-visits";
import { actionFailure, type ActionFailure } from "./use-failure-line";
import { useFrappClient } from "./use-frapp-client";

/** A crowded room's connection drops a request; a refusal is an answer. */
const retryUnlessRefused = (count: number, error: unknown) =>
  count < 3 && canTryAgain(error);

/** Whether the read failed because the event or its link is gone. */
export function councilCheckInIsGone(error: unknown): boolean {
  return codeOf(error) === COUNCIL_EVENT_REFUSAL.notFound;
}

/** The code now and who is here, for whatever shows it (#8909). */
export function useCouncilScreen(key: string | null) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const queryKey = ["council-screen", key];
  const read = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const opening = queryClient.getQueryData(queryKey) === undefined;
      const { data, error } = await client.GET("/v1/council-screens/{key}", {
        params: {
          path: { key: key! },
          query: opening ? { opening: "true" } : {},
        },
        signal,
      });
      if (error) throw error;
      return data as CouncilScreen;
    },
    enabled: !!key,
    // A code from the last time it was up has stopped working.
    gcTime: 0,
    // The next read is the retry, and it runs with no connection too, so the
    // page notices when its code has stopped working.
    retry: false,
    networkMode: "always",
    refetchIntervalInBackground: true,
    refetchInterval: (query) =>
      councilCheckInIsGone(query.state.error)
        ? false
        : councilScreenPollMs(query.state.data),
  });
  return {
    ...read,
    state: read.data
      ? councilScreenState(read.data, {
          readAt: read.dataUpdatedAt,
          failedAt: read.errorUpdatedAt,
        })
      : null,
  };
}

/** Why a scan checked nobody in. */
export type CouncilScanRefusal = "changed" | "closed" | "gone";

function scanRefusal(error: unknown): CouncilScanRefusal | null {
  switch (codeOf(error)) {
    case COUNCIL_CHECK_IN_REFUSAL.code:
      return "changed";
    case COUNCIL_CHECK_IN_REFUSAL.closed:
      return "closed";
    case COUNCIL_EVENT_REFUSAL.notFound:
      return "gone";
    default:
      return null;
  }
}

export type CouncilScan =
  | { at: "loading" }
  | { at: "refused"; why: CouncilScanRefusal; again: ScanAgain | null }
  | { at: "failed"; error: unknown; retrying: boolean; retry: () => void }
  | { at: "here"; here: CouncilCheckInHere }
  | { at: "form"; start: CouncilCheckInStart; again: ScanAgain };

/**
 * The same code sent again, for a scan from before check-in opened or a form
 * left too long: a picture of the code is the only one there is.
 */
export type ScanAgain = { run: () => void; running: boolean };

/**
 * One scan: the code becomes a pass, and a member of one of the event's
 * chapters is checked in with it. Anyone else gets the short form. Both steps
 * can be sent twice and check in once, so they are reads that keep their
 * answer. `kept` is a pass from before signing in, which the code itself
 * wouldn't outlast, until the scan is sent again.
 */
export function useCouncilScan({
  eventId,
  token,
  signedIn,
  kept = null,
  onStarted,
}: {
  eventId: string;
  token: string;
  /** `null` while it isn't known. */
  signedIn: boolean | null;
  kept?: CouncilCheckInStart | null;
  onStarted?: (start: CouncilCheckInStart) => void;
}): CouncilScan {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const [sentAgain, setSentAgain] = useState(false);
  const before = sentAgain ? null : kept;
  const started = useQuery({
    queryKey: ["council-scan", eventId, token],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.POST("/v1/council-check-ins/start", {
        signal,
        body: { event_id: eventId, token },
      });
      if (error) throw error;
      const start = data as CouncilCheckInStart;
      onStarted?.(start);
      return start;
    },
    enabled: !before,
    retry: retryUnlessRefused,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const start = before ?? started.data;
  const mine = useQuery({
    queryKey: ["council-scan", eventId, "mine", start?.pass],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.POST("/v1/council-check-ins/mine", {
        signal,
        body: { event_id: eventId, pass: start!.pass },
      });
      if (error) throw error;
      // The chapter's own page of the event counts them now.
      void queryClient.invalidateQueries({ queryKey: councilVisitKeys });
      return { here: (data?.here ?? null) as CouncilCheckInHere | null };
    },
    enabled: signedIn === true && !!start,
    retry: retryUnlessRefused,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const again: ScanAgain = {
    run: () => {
      setSentAgain(true);
      void started.refetch({ cancelRefetch: false });
    },
    running: started.isFetching || mine.isFetching,
  };
  const stuck = [started, mine].find((step) => step.isError);
  if (stuck) {
    const why = scanRefusal(stuck.error);
    return why
      ? {
          at: "refused",
          why,
          // A code turned away as old stays old; a pass can be had again.
          again:
            why === "closed" || (why === "changed" && stuck === mine)
              ? again
              : null,
        }
      : {
          at: "failed",
          error: stuck.error,
          retrying: stuck.isFetching,
          retry: () => void stuck.refetch(),
        };
  }
  if (!start || signedIn === null) return { at: "loading" };
  if (!signedIn) return { at: "form", start, again };
  if (!mine.data) return { at: "loading" };
  return mine.data.here
    ? { at: "here", here: mine.data.here }
    : { at: "form", start, again };
}

/** The short form: a name, a chapter, and a role when the event asks. */
export function useCouncilCheckInForm(start: CouncilCheckInStart) {
  const client = useFrappClient();
  const [draft, setDraft] = useState<CouncilCheckInDraft>(NEW_COUNCIL_CHECK_IN);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [refused, setRefused] = useState<CouncilScanRefusal | null>(null);
  const [done, setDone] = useState<{
    name: string;
    done: CouncilCheckInDone;
  } | null>(null);
  const send = useMutation({
    mutationKey: ["council-check-in", "typed"],
    mutationFn: async (typed: CouncilCheckInDraft) => {
      const { data, error } = await client.POST("/v1/council-check-ins/typed", {
        body: {
          event_id: start.event.id,
          pass: start.pass,
          name: typed.name.trim(),
          chapter_id: typed.chapterId!,
          role: typed.role === NO_COUNCIL_ROLE ? null : typed.role,
        },
      });
      if (error) throw error;
      return data as CouncilCheckInDone;
    },
    onSuccess: (data, typed) =>
      setDone({ name: typed.name.trim(), done: data }),
    onError: (error) => {
      const why = scanRefusal(error);
      if (why) setRefused(why);
      else
        setFailure(
          actionFailure(error, failureLine(error, WORDS.submitFailed)),
        );
    },
  });
  const unmet = councilCheckInUnmet(draft, start.roles);
  return {
    draft,
    change: (next: Partial<CouncilCheckInDraft>) => {
      setFailure(null);
      setDraft((current) => ({ ...current, ...next }));
    },
    /** What still holds Check in back, or null. */
    unmet,
    sending: send.isPending,
    submit: () => {
      if (unmet || send.isPending) return;
      setFailure(null);
      send.mutate(draft);
    },
    failure,
    refused,
    done,
    /** Another person on the same phone, most likely from the same chapter. */
    someoneElse: () => {
      setDraft((current) => ({
        ...NEW_COUNCIL_CHECK_IN,
        chapterId: current.chapterId,
      }));
      setDone(null);
    },
  };
}
