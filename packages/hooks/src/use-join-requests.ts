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

type Answer = "accept" | "decline";

/** How many show before Show all, so the council's members stay in reach. */
const SHOWN_FIRST = 3;

const joinRequestsKey = (chapterId: string | null) => [
  "council",
  chapterId,
  "join-requests",
];

/**
 * Who asked to join the council that is open, one read behind the Directory's
 * members and who asked over them. A chapter has none, so nothing is read
 * there (#8086).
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
 * Who asked to join the council, over the Directory's members on web and the
 * phone, for people who can invite. Accept makes the person a member, so the
 * row leaves here for the list under it; Decline puts the ask away, and the
 * person isn't told. Several can be answered at once.
 *
 * `tell` is the app's `tellAs`.
 */
export function useJoinRequests(tell: Tell) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const read = useOpenJoinRequests();
  const [all, setAll] = useState(false);
  const [answering, setAnswering] = useState<ReadonlySet<string>>(new Set());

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
    // The row stays busy until the lists say where the person is now.
    onSettled: () =>
      Promise.all(
        [
          joinRequestsKey(chapterId),
          ["members", chapterId],
          // Someone invited as well has joined there.
          ["invites", chapterId],
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  });

  async function send(row: JoinRequest, as: Answer) {
    if (answering.has(row.id)) return;
    setAnswering((now) => new Set(now).add(row.id));
    try {
      await answer.mutateAsync({ id: row.id, as });
      if (as === "accept") tell(WORDS.joined(joinRequestName(row)));
    } catch (error) {
      tell(
        failureLine(
          error,
          as === "accept" ? WORDS.acceptFailed : WORDS.declineFailed,
        ),
        "failed",
        canTryAgain(error) ? () => void send(row, as) : undefined,
      );
    } finally {
      setAnswering((now) => {
        const rest = new Set(now);
        rest.delete(row.id);
        return rest;
      });
    }
  }

  const rows = read.data ?? [];
  return {
    /** Everyone asking, the longest wait first. */
    count: rows.length,
    /** Those drawn: the first few, until Show all. */
    rows: all ? rows : rows.slice(0, SHOWN_FIRST),
    showAll:
      !all && rows.length > SHOWN_FIRST
        ? {
            label: WORDS.showAll(rows.length),
            open: () => setAll(true),
          }
        : null,
    /** Being read for the first time: nobody has seen who asked. */
    loading: read.isLoading,
    /** The first read failed, and what it said. */
    failed: read.isError && read.data === undefined,
    error: read.error,
    retry: () => void read.refetch(),
    retrying: read.isFetching,
    /** A row whose answer is on its way. */
    answering: (row: JoinRequest) => answering.has(row.id),
    accept: (row: JoinRequest) => void send(row, "accept"),
    decline: (row: JoinRequest) => void send(row, "decline"),
  };
}

/** What a row is called: their name, or the address they proved. */
export function joinRequestName(row: JoinRequest): string {
  return row.name ?? row.school_email ?? WORDS.someone;
}
