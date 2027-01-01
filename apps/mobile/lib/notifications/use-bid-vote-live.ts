/**
 * The chapter's vote on bids, live (#7674), on the phone's client. What a
 * signal does is the shared hooks': `useRushBidVoteLive`, mounted here once,
 * app-wide, from `components/app-runtime.tsx`, for a signed-in member of a
 * chapter with Recruitment on (a council votes on no bids), and
 * `useRushBidVotePage`, which the vote's own screen gives `attachBidVote`.
 */
import {
  useRushBidVoteLive,
  type RushBidVoteAttach,
  type RushBidVoteChannel,
} from "@repo/hooks/use-rush-bid-vote";
import { useCurrentChapter } from "@repo/hooks";
import { attachTopicChannel } from "@repo/chat-core/topic-attach";
import { isModuleEnabled } from "@repo/validation";
import { getSupabaseClient } from "@/lib/supabase";
import { resolveTenantKind } from "@repo/hooks/tenant-kind";
import { useIsApiAuthenticated } from "@/lib/use-is-api-authenticated";

export const attachBidVote: RushBidVoteAttach = (topic, configure, options) => {
  const client = getSupabaseClient();
  if (!client) return () => undefined;
  return attachTopicChannel(
    client,
    topic,
    (channel) => {
      configure(channel as unknown as RushBidVoteChannel);
      return channel;
    },
    options,
  );
};

export function useBidVoteLiveRuntime(): void {
  const signedIn = useIsApiAuthenticated();
  const chapter = useCurrentChapter({ enabled: signedIn }).data;
  useRushBidVoteLive({
    attach: attachBidVote,
    enabled:
      signedIn &&
      resolveTenantKind({ current: chapter }) === "chapter" &&
      isModuleEnabled(chapter?.enabled_modules, "rush"),
  });
}
