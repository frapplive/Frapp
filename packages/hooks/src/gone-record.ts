import type { Query, QueryClient } from "@tanstack/react-query";
import { statusOf } from "@repo/api-sdk";
import { chatBackgroundKeys } from "./use-chat-background";
import { importantMessageKeys } from "./use-important-messages";

/**
 * Which cached reads belong to a record the server no longer has (#5936): a
 * deleted channel, a removed member.
 */
export type GoneQuery = (query: Query) => boolean;

/**
 * Stops reading a record the server no longer has (#5936). A read in flight is
 * cancelled, and a cached one no screen holds is dropped. One a screen still
 * holds is left where it is, not refetched: dropping it under a mounted
 * observer makes the observer build it afresh on its next render, which reads
 * it again and gets the 404 this exists to avoid. It goes when its screen does:
 * every caller but one moves off the record. The phone's thread stays on a
 * gone channel to say so, and turns off its own read's refetch on focus while
 * it does (`useChannel`'s `refetchOnWindowFocus`).
 *
 * Pair it with re-reads that pass over the same queries (`except` on
 * `invalidateChannelSet`, or a `predicate`): a re-read of the whole family
 * would otherwise refetch the gone record's mounted reads into 404s.
 */
export function forgetGoneQueries(
  queryClient: QueryClient,
  isGone: GoneQuery,
): void {
  void queryClient.cancelQueries({ predicate: isGone });
  queryClient.removeQueries({ predicate: isGone, type: "inactive" });
}

/**
 * Channels this client has seen go (#5936): deleted here, refused by Realtime
 * (#5765), or answered 403 or 404 on their own read. Read stamps skip them
 * (`useMarkChannelRead`, the activity handler), whichever screen sends one on
 * the way out. Cleared when the channel's own read succeeds again, as a role
 * given back makes it do.
 */
const goneChannels = new Set<string>();

export function markChannelGone(channelId: string): void {
  goneChannels.add(channelId);
}

export function markChannelBack(channelId: string): void {
  goneChannels.delete(channelId);
}

/** Whether this client has seen `channelId` go, and not seen it back. */
export function isChannelGone(channelId: string): boolean {
  return goneChannels.has(channelId);
}

/**
 * Whether a channel's own read failed because the channel is gone for this
 * member: 404, deleted, or 403, their access went.
 */
export function isChannelGoneError(error: unknown): boolean {
  const status = statusOf(error);
  return status === 404 || status === 403;
}

/**
 * A channel's own reads: its detail, pins, attachments and avatars (under
 * `["channels", id]`), its member list, its important strip and its
 * background. Not the chapter-wide summaries that merely mention it.
 */
export function channelOwnQuery(channelId: string): GoneQuery {
  return ({ queryKey }) => {
    const [scope, second, third, fourth] = queryKey;
    if (scope === "channels") return second === channelId;
    if (scope === "members") return third === "channel" && fourth === channelId;
    if (
      scope === importantMessageKeys.all[0] ||
      scope === chatBackgroundKeys.all[0]
    ) {
      return third === "detail" && fourth === channelId;
    }
    return false;
  };
}

/**
 * A removed member's own profile read, `["members", chapterId, "by-user",
 * userId]`. Keyed by `users.id` while removal names the membership, so it is
 * matched by the membership id in its answer.
 */
export function memberOwnQuery(memberId: string): GoneQuery {
  return ({ queryKey, state }) => {
    if (queryKey[0] !== "members" || queryKey[2] !== "by-user") return false;
    const data = state.data as { id?: unknown } | undefined;
    return data?.id === memberId;
  };
}
