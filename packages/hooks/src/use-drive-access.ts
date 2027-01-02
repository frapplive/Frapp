"use client";

import { useEffect, useRef, useState } from "react";
import { codeOf, statusOf } from "@repo/api-sdk";
import { record } from "@repo/observability/identified-posthog";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  DRIVE_ACCESS_WORDS as WORDS,
  driveAccessLine,
  driveAccessProblemLine,
  driveAccessRows,
  driveAccessSearched,
  driveAccessWarns,
  driveFoldersDone,
  searchDriveAccessRows,
  type DriveAccess,
  type DriveAccessReview,
} from "./drive-access";
import { useChatOnly } from "./chapter-gates";
import { canTryAgain, errorCopy, failureLine } from "./error-copy";
import { documentsSummaryKey } from "./use-documents";
import type { Tell } from "./use-failure-line";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import {
  googleDriveKeys,
  useGoogleDriveStatus,
  type GoogleDriveStatus,
} from "./use-google-drive";
import { useMemberDisplayNames } from "./use-members";

/** How often the review is read again while Frapp reads the folders. */
const READING_POLL_MS = 2_000;
/** The routes' refusals are sentences for the officer reading them. */
const AS_SENT = { serverWritesForMembers: true } as const;

/** What a refusal says of itself, or null. */
const reasonOf = (error: unknown): string | null =>
  errorCopy(error, "", AS_SENT) || null;

const recordAs = (action: "review" | "on" | "off") => ({
  onSuccess: () => record("drive-access", { action, ok: true }),
  onError: () => record("drive-access", { action, ok: false }),
});

/**
 * Who would lose and get access. Asking starts Frapp reading the folders, and
 * asking again while it reads says how far it has come. A list that is no
 * longer true starts over by itself.
 */
function driveAccessReviewQuery(client: FrappClient, chapterId: string) {
  return queryOptions({
    queryKey: googleDriveKeys.detail(chapterId, "access-review"),
    queryFn: async ({
      client: cache,
      queryKey,
      signal,
    }): Promise<DriveAccessReview> => {
      const before = cache.getQueryData<DriveAccessReview>(queryKey);
      if (before && !before.ready && !before.problem) {
        const read = await client.GET("/v1/google-drive/access/review", {
          signal,
        });
        if (read.data) return read.data;
        const status = statusOf(read.error) ?? read.response.status;
        if (status !== 404 && status !== 409) throw read.error;
      }
      const { data, error } = await client.POST(
        "/v1/google-drive/access/review",
        { signal },
      );
      if (error) throw error;
      return data;
    },
    staleTime: 10_000,
    // A refusal is an answer; only a dropped call is worth another try.
    retry: (failures, error) => canTryAgain(error) && failures < 2,
    refetchOnWindowFocus: false,
  });
}

/** Goes on only while the page that asked is still open. */
function useIfStillOpen() {
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  return (then: () => void) => {
    if (open.current) then();
  };
}

/** Keeps what the switch just answered, for every screen that reads it. */
function useAccessWriter() {
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return (access: DriveAccess) => {
    if (!chapterId) return;
    queryClient.setQueryData<GoogleDriveStatus>(
      googleDriveKeys.chapter(chapterId),
      (current) => current && { ...current, access },
    );
    // A file's permissions and its way into Drive depend on it.
    void queryClient.invalidateQueries({
      queryKey: documentsSummaryKey(chapterId),
    });
  };
}

/**
 * The switch in Settings › Resources › Google Drive. Turning it on opens the
 * review, where the officer says yes; turning it off is done at once and
 * changes nobody's access.
 */
export function useDriveAccessSwitch({
  tell,
  onReview,
}: {
  tell: Tell;
  /** Opens the review. */
  onReview: () => void;
}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  const write = useAccessWriter();
  const ifStillOpen = useIfStillOpen();
  const names = useMemberDisplayNames();
  const chatOnly = useChatOnly();
  const access = useGoogleDriveStatus().data?.access ?? null;
  /** Frapp is a Viewer on the folder, which the officer changes in Drive. */
  const [askingForEditor, setAskingForEditor] = useState(false);

  const start = useMutation({
    mutationKey: ["google-drive", "access-review"],
    mutationFn: () =>
      queryClient.fetchQuery({
        ...driveAccessReviewQuery(client, chapterId!),
        staleTime: 0,
      }),
    ...recordAs("review"),
  });
  const recordedOff = recordAs("off");
  const stop = useMutation({
    mutationKey: ["google-drive", "access-off"],
    mutationFn: async () => {
      const { error } = await client.DELETE("/v1/google-drive/access");
      if (error) throw error;
    },
    onSuccess: () => {
      recordedOff.onSuccess();
      if (access) {
        write({ ...access, state: "off", updating: false, problem: null });
      }
    },
    onError: recordedOff.onError,
  });

  const review = async () => {
    if (!chapterId || start.isPending) return;
    try {
      await start.mutateAsync();
      setAskingForEditor(false);
      ifStillOpen(onReview);
    } catch (error) {
      if (codeOf(error) === "google_drive.make_editor") {
        setAskingForEditor(true);
        return;
      }
      tell(
        failureLine(error, WORDS.failed, AS_SENT),
        "failed",
        canTryAgain(error) ? () => void review() : undefined,
      );
    }
  };
  const turnOff = async () => {
    if (stop.isPending) return;
    try {
      await stop.mutateAsync();
      tell(WORDS.turnedOff);
    } catch (error) {
      tell(
        failureLine(error, WORDS.turnOffFailed, AS_SENT),
        "failed",
        canTryAgain(error) ? () => void turnOff() : undefined,
      );
    }
  };

  const on = access?.state === "on";
  return {
    /** A chapter that is chat only can turn it off, and not on. */
    shown: access !== null && (on || !chatOnly),
    on,
    line: access && driveAccessLine(access, names.nameFor),
    /** Frapp can't do all of it until someone does something. */
    warns: access !== null && driveAccessWarns(access),
    busy: start.isPending || stop.isPending,
    flip: () => void (on ? turnOff() : review()),
    askingForEditor,
    stopAsking: () => setAskingForEditor(false),
    /** Once they made Frapp an Editor. */
    checkAgain: () => void review(),
  };
}

type DriveAccessSwitch = ReturnType<typeof useDriveAccessSwitch>;

/** The review, on its own page, and Turn on. */
export function useDriveAccessReview({
  tell,
  onTurnedOn,
}: {
  tell: Tell;
  /** Back to the switch. */
  onTurnedOn: () => void;
}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const write = useAccessWriter();
  const ifStillOpen = useIfStillOpen();
  const names = useMemberDisplayNames();
  const status = useGoogleDriveStatus();
  const on = status.data?.access?.state === "on";
  const [query, setQuery] = useState("");
  const read = useQuery({
    ...driveAccessReviewQuery(client, chapterId!),
    enabled: !!chapterId && !status.isPending && !on,
    refetchInterval: ({ state: { data, status } }) =>
      status !== "error" && data && !data.ready && !data.problem
        ? READING_POLL_MS
        : false,
  });
  const review = read.data;

  const recorded = recordAs("on");
  const turnOn = useMutation({
    mutationKey: ["google-drive", "access-on"],
    mutationFn: async (seen: string) => {
      const { data, error } = await client.POST("/v1/google-drive/access", {
        body: { seen },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (access) => {
      recorded.onSuccess();
      write(access);
    },
    onError: recorded.onError,
  });
  const press = async () => {
    if (!review?.seen || turnOn.isPending) return;
    try {
      await turnOn.mutateAsync(review.seen);
      tell(WORDS.turnedOn);
      ifStillOpen(onTurnedOn);
    } catch (error) {
      if (codeOf(error) === "google_drive.access_changed") {
        tell(WORDS.changed);
        void read.refetch();
        return;
      }
      tell(
        failureLine(error, WORDS.turnOnFailed, AS_SENT),
        "failed",
        canTryAgain(error) ? () => void press() : undefined,
      );
    }
  };

  // Someone else turned it on, or its address was kept: nothing to review.
  const alreadyOn = on && turnOn.isIdle;
  useEffect(() => {
    if (alreadyOn) onTurnedOn();
    // Once, whichever function goes back by then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alreadyOn]);

  const rows = review?.ready ? driveAccessRows(review, names.nameFor) : null;
  const searched = rows !== null && driveAccessSearched(rows);
  const problem = review?.problem ?? null;
  return {
    /** There is no list, and why, when a refusal or what stops Frapp says so. */
    failure: read.isError
      ? { reason: reasonOf(read.error) }
      : problem
        ? { reason: driveAccessProblemLine(problem) }
        : null,
    retry: () => {
      void status.refetch();
      void read.refetch();
    },
    retrying: read.isFetching,
    /** While Frapp reads the folders: how many, and how far along. */
    progress: {
      line: review ? driveFoldersDone(review) : null,
      share:
        review && review.folders_total > 0
          ? review.folders_done / review.folders_total
          : 0,
    },
    // What was typed stops counting once the list is too short to search.
    rows: searched ? searchDriveAccessRows(rows, query) : rows,
    /** The search, once the list is long enough for one. */
    search: searched ? { query, setQuery } : null,
    faces: names,
    turnOn: {
      ready: rows !== null,
      busy: turnOn.isPending,
      press: () => void press(),
    },
  };
}

export type DriveAccessReviewModel = ReturnType<typeof useDriveAccessReview>;
