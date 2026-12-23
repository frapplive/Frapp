"use client";

import {
  useRushBidVoteLive,
  type RushBidVoteAttach,
  type RushBidVoteChannel,
} from "@repo/hooks/use-rush-bid-vote";
import { attachRealtimeChannel } from "@/lib/realtime/supabase-realtime";

/**
 * Web's Realtime client, for the vote on bids' live topics (#7674;
 * `@repo/hooks/use-rush-bid-vote`, which holds what a signal does): the
 * chapter's, below, and an open vote's own, which its page joins.
 */
export const attachBidVote: RushBidVoteAttach = (topic, configure, options) =>
  attachRealtimeChannel(
    topic,
    (channel) => {
      configure(channel as unknown as RushBidVoteChannel);
      return channel;
    },
    options,
  );

/** The chapter's votes, live. Mounted once, by the shell (`shell-live.tsx`). */
export function useBidVoteLive(enabled: boolean): void {
  useRushBidVoteLive({ attach: attachBidVote, enabled });
}
