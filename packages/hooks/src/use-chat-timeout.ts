/**
 * Chat timeouts (#6006, `spec/behavior/chat/README.md` § Timeouts) and mutes
 * (#6334, § Mutes): the caller's own timeout and mutes, which the composer
 * reads to say "You're timed out until 3:40 PM" or "You're muted in
 * #general", and an officer's Time out, Lift timeout, Mute and Unmute.
 *
 * The copy and the predicates live in `@repo/chat-core/chat-timeout` and
 * `@repo/chat-core/chat-mute`; the rules in `@repo/validation`.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  isChatTimeoutActive,
  MY_CHAT_TIMEOUT_QUERY_ROOT,
  type ChatTimeoutDurationKey,
} from "@repo/validation";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * The caller's own timeout and mutes in the active chapter. A chapter with
 * nothing running reads `{ until: null, reason: null, mutes: [] }`. A failed read (a council,
 * or an older API) reads as none: the server still refuses a timed-out write,
 * and chat-core's `refreshTimeoutIfRefused` re-reads this when it does.
 */
export function useMyChatTimeout() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: [MY_CHAT_TIMEOUT_QUERY_ROOT, chapterId, "me"],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/chat/timeout", { signal });
      if (error) return { until: null, reason: null, mutes: [] };
      // An API from before mutes (#6334) leaves them out.
      return { ...data, mutes: data.mutes ?? [] };
    },
    // Read again on focus and every few minutes, so a timeout an officer set
    // while the app sat open shows up without a refused send first; every
    // minute while one runs, so a lift reaches the composer within a minute
    // (the member's own clock ends it on time on its own). A mute has no end,
    // so while one holds the same minute brings an unmute.
    staleTime: 60_000,
    refetchInterval: (query) =>
      isChatTimeoutActive(query.state.data?.until) ||
      (query.state.data?.mutes?.length ?? 0) > 0
        ? 60_000
        : 5 * 60_000,
    enabled: !!chapterId,
  });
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
      reason,
    }: {
      memberId: string;
      duration: ChatTimeoutDurationKey;
      reason?: string | null;
    }) => {
      const { data, error } = await client.PUT(
        "/v1/members/{id}/chat-timeout",
        {
          params: { path: { id: memberId } },
          body: { duration, reason: reason?.trim() || null },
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
      reason,
    }: {
      memberId: string;
      channelId: string | null;
      reason?: string | null;
    }) => {
      const body = { reason: reason?.trim() || null };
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
