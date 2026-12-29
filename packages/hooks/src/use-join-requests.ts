"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { JOIN_REQUEST_WORDS as WORDS } from "@repo/validation";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { canTryAgain, failureLine } from "./error-copy";
import { useIsCouncil } from "./tenant-kind";
import type { Tell } from "./use-failure-line";
import {
  joinRequestNotices,
  useMarkNotificationsRead,
  useNotifications,
} from "./use-notifications";

/** Someone asking to join the council that is open (#8757). */
export type JoinRequest = components["schemas"]["JoinRequestDto"];

type Answer = "accept" | "dismiss";

const joinRequestsKey = (chapterId: string | null) => [
  "council",
  chapterId,
  "join-requests",
];

/**
 * Who asked to join the council that is open, one read behind the Invited
 * tab's count and its list. A chapter has none, so nothing is read there
 * (#8086).
 */
export function useOpenJoinRequests(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const council = useIsCouncil();
  return useQuery({
    queryKey: joinRequestsKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/council/join-requests", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    enabled: (options?.enabled ?? true) && council && !!chapterId,
  });
}

/**
 * Mark read the notices that someone asked to join the council, while the list
 * of who asked is in front of an officer (#9332). Nothing else but opening the
 * notice, or Mark all read, reads one.
 *
 * The list can be older than the notice, so who asked is read again first, on
 * arrival and for each new notice, and a read that fails leaves them unread.
 */
export function useMarkJoinRequestNoticesSeen({
  enabled = true,
}: { enabled?: boolean } = {}): void {
  // The list has its own read of these; this one only asks for it again.
  const { refetch } = useOpenJoinRequests({ enabled: false });
  const { mutate } = useMarkNotificationsRead();
  const notices = joinRequestNotices(useNotifications().data);
  const listed = notices.map((notice) => notice.id).join(",");
  const unread = useRef<string[]>([]);
  useEffect(() => {
    unread.current = notices
      .filter((notice) => notice.unread)
      .map((notice) => notice.id);
  });
  useEffect(() => {
    if (!enabled || !listed) return;
    let left = false;
    refetch({ throwOnError: true }).then(
      () => {
        if (left || unread.current.length === 0) return;
        mutate({ ids: unread.current });
      },
      () => undefined,
    );
    return () => {
      left = true;
    };
  }, [enabled, listed, mutate, refetch]);
}

/**
 * Who asked to join the council, over the Directory's Invited list on web and
 * the phone, for people who can invite. Invite sends the council's normal
 * invite, so the row leaves here for Waiting; Dismiss puts it away, and the
 * person isn't told. Several can be answered at once.
 *
 * `tell` is the app's `tellAs`.
 */
export function useJoinRequests(tell: Tell) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const read = useOpenJoinRequests();
  /** The rows being answered, and how. */
  const [answering, setAnswering] = useState<Readonly<Record<string, Answer>>>(
    {},
  );

  const answer = useMutation({
    mutationKey: ["council", "answer-join-request"],
    mutationFn: async ({ id, as }: { id: string; as: Answer }) => {
      const params = { path: { requestId: id } };
      const { error } =
        as === "accept"
          ? await client.POST("/v1/council/join-requests/{requestId}/accept", {
              params,
            })
          : await client.POST("/v1/council/join-requests/{requestId}/dismiss", {
              params,
            });
      if (error) throw error;
    },
    // Another officer may have answered first, so a failure reads again too.
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: joinRequestsKey(chapterId),
      });
      void queryClient.invalidateQueries({ queryKey: ["invites", chapterId] });
    },
  });

  async function send(row: JoinRequest, as: Answer) {
    if (answering[row.id]) return;
    setAnswering((now) => ({ ...now, [row.id]: as }));
    try {
      await answer.mutateAsync({ id: row.id, as });
      if (as === "accept") tell(WORDS.invited(joinRequestName(row)));
    } catch (error) {
      tell(
        failureLine(
          error,
          as === "accept" ? WORDS.inviteFailed : WORDS.dismissFailed,
        ),
        "failed",
        canTryAgain(error) ? () => void send(row, as) : undefined,
      );
    } finally {
      setAnswering((now) => {
        const rest = { ...now };
        delete rest[row.id];
        return rest;
      });
    }
  }

  return {
    rows: read.data ?? [],
    /** Being read for the first time: an empty list isn't said to be empty. */
    loading: read.isLoading,
    /** The first read failed, and what it said. */
    failed: read.isError && read.data === undefined,
    error: read.error,
    retry: () => void read.refetch(),
    retrying: read.isFetching,
    inviting: (row: JoinRequest) => answering[row.id] === "accept",
    invite: (row: JoinRequest) => void send(row, "accept"),
    dismiss: (row: JoinRequest) => void send(row, "dismiss"),
  };
}

/** What a row is called: their name, or the address they proved. */
export function joinRequestName(row: JoinRequest): string {
  return row.name ?? row.school_email ?? WORDS.someone;
}
