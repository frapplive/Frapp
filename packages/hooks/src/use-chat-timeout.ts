/**
 * Chat timeouts (#6006, `spec/behavior/chat/README.md` § Timeouts) and mutes
 * (#6334, § Mutes): the caller's own timeout and mutes, which hold the
 * composer in a box ("Timed out, 42 minutes left", "Muted in #general",
 * #8299), and an officer's Time out, Lift timeout, Mute and Unmute. Neither
 * carries a reason since #8299.
 *
 * The copy and the predicates live in `@repo/chat-core/chat-timeout`,
 * `@repo/chat-core/chat-mute` and `@repo/chat-core/composer-hold`; the rules
 * in `@repo/validation`.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { composerHold, type ComposerHold } from "@repo/chat-core/composer-hold";
import {
  isBetweenChapters,
  isChatTimeoutActive,
  MY_CHAT_TIMEOUT_QUERY_ROOT,
  type ChatTimeoutDurationKey,
} from "@repo/validation";
import { useSharedConversations } from "./shared-conversations";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useNow } from "./use-now";

/**
 * The caller's own timeout and mutes in the active chapter. A chapter with
 * nothing running reads `{ until: null, mutes: [] }`. A failed read (a council,
 * or an older API) reads as none: the server still refuses a timed-out write,
 * and chat-core's `refreshHoldIfRefused` re-reads this when it does.
 */
export function useMyChatTimeout() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: [MY_CHAT_TIMEOUT_QUERY_ROOT, chapterId, "me"],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/chat/timeout", { signal });
      if (error) return { until: null, mutes: [] };
      // An API from before mutes (#6334) leaves them out.
      return { until: data.until, mutes: data.mutes ?? [] };
    },
    // Read again every few minutes, so a timeout an officer set while the
    // app sat open shows up without a refused send first; every minute while
    // one runs, so a lift reaches the composer within a minute (the member's
    // own clock ends it on time on its own). A mute has no end, so while one
    // holds the same minute brings an unmute. The shell keeps this read
    // mounted on every page, and it is fresh for as long as it polls, so
    // opening a channel never reads it again (`scripts/request-budgets.json`).
    staleTime: (query) => moderationPollMs(query.state.data),
    refetchInterval: (query) => moderationPollMs(query.state.data),
    enabled: !!chapterId,
  });
}

/** How often the caller's own moderation is read again. */
function moderationPollMs(
  data: { until: string | null; mutes?: readonly unknown[] } | undefined,
): number {
  return isChatTimeoutActive(data?.until) || (data?.mutes?.length ?? 0) > 0
    ? 60_000
    : 5 * 60_000;
}

/**
 * What holds the composer in `channel` (`composerHold`): the caller's own
 * timeout, counted down on this device's clock, or a mute there, or between
 * chapters Frapp's stop. `null` when they can post, and in a DM. The box goes
 * the moment one ends, not at the next tick, so the composer comes back on
 * time, and a stop's end reads its list again, which holds what they may post
 * in.
 */
export function useComposerHold(
  channel:
    | { id?: string | null; name?: string | null; type?: string | null }
    | null
    | undefined,
): ComposerHold | null {
  const mine = useMyChatTimeout();
  const between = Boolean(channel && isBetweenChapters(channel));
  const { data: shared, refetch: rereadShared } = useSharedConversations({
    enabled: between,
  });
  const tick = useNow();
  // Set when a timeout's end passes between ticks.
  const [ended, setEnded] = useState(0);
  const now = new Date(Math.max(tick, ended));
  const hold = composerHold({
    timeout: mine.data,
    mutes: mine.data?.mutes,
    stopped: shared?.stopped,
    channel,
    now,
  });
  const endsAt = hold?.endsAt ?? null;
  useEffect(() => {
    if (endsAt === null) return;
    const timer = setTimeout(
      () => {
        setEnded(Date.now());
        if (between) void rereadShared();
      },
      Math.max(0, endsAt - Date.now()) + 50,
    );
    return () => clearTimeout(timer);
  }, [endsAt, between, rereadShared]);
  return hold;
}

/**
 * Time a member out, by their membership id. Offer it where the profile read
 * says `viewer_can_timeout`, or from a message's menu (`canTimeOutSender`),
 * where the server's rank rule answers a 403 the dialog shows.
 */
export function useTimeOutMember() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["members", "chat-timeout"],
    mutationFn: async ({
      memberId,
      duration,
    }: {
      memberId: string;
      duration: ChatTimeoutDurationKey;
    }) => {
      const { data, error } = await client.PUT(
        "/v1/members/{id}/chat-timeout",
        {
          params: { path: { id: memberId } },
          body: { duration },
        },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      // The member's profile shows it, with Lift timeout.
      queryClient.invalidateQueries({ queryKey: ["members", chapterId] });
    },
  });
}

/** Lift a member's timeout early, by their membership id. */
export function useLiftChatTimeout() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["members", "lift-chat-timeout"],
    mutationFn: async ({ memberId }: { memberId: string }) => {
      const { data, error } = await client.DELETE(
        "/v1/members/{id}/chat-timeout",
        { params: { path: { id: memberId } } },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members", chapterId] });
    },
  });
}

/**
 * Mute a member in one channel, or in every channel when `channelId` is
 * `null` (#6334), by their membership id. Offer it where the profile read
 * says `viewer_can_mute`, or from a message's menu (`canMuteSender`), where
 * the server's rank rule answers a 403 the form shows.
 */
export function useMuteMember() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["members", "chat-mute"],
    mutationFn: async ({
      memberId,
      channelId,
    }: {
      memberId: string;
      channelId: string | null;
    }) => {
      const body = {};
      const { data, error } =
        channelId === null
          ? await client.PUT("/v1/members/{id}/chat-mutes/everywhere", {
              params: { path: { id: memberId } },
              body,
            })
          : await client.PUT("/v1/members/{id}/chat-mutes/{channelId}", {
              params: { path: { id: memberId, channelId } },
              body,
            });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      // The member's profile lists it, with Unmute.
      queryClient.invalidateQueries({ queryKey: ["members", chapterId] });
    },
  });
}

/** Unmute a member in one channel, or everywhere when `channelId` is `null`. */
export function useUnmuteMember() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["members", "chat-unmute"],
    mutationFn: async ({
      memberId,
      channelId,
    }: {
      memberId: string;
      channelId: string | null;
    }) => {
      const { data, error } =
        channelId === null
          ? await client.DELETE("/v1/members/{id}/chat-mutes/everywhere", {
              params: { path: { id: memberId } },
            })
          : await client.DELETE("/v1/members/{id}/chat-mutes/{channelId}", {
              params: { path: { id: memberId, channelId } },
            });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members", chapterId] });
    },
  });
}
