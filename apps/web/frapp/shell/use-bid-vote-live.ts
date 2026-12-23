"use client";

import {
  useRushBidVoteLive,
  type RushBidVoteAttach,
  type RushBidVoteChannel,
} from "@repo/hooks/use-rush-bid-vote";
import { attachRealtimeChannel } from "@/lib/realtime/supabase-realtime";

/**
 * Web's binding of the chapter's vote on bids, live (#7674;
 * `@repo/hooks/use-rush-bid-vote`, which holds what a signal does): web's
 * Realtime client. Mounted once, by the shell (`shell-live.tsx`).
 */
const attach: RushBidVoteAttach = (topic, configure, options) =>
  attachRealtimeChannel(
    topic,
    (channel) => {
      configure(channel as unknown as RushBidVoteChannel);
      return channel;
    },
    options,
  );

export function useBidVoteLive(enabled: boolean): void {
  useRushBidVoteLive({ attach, enabled });
}
