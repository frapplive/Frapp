/**
 * The chapter's vote on bids, live (#7674), mounted once, app-wide, from
 * `components/app-runtime.tsx`. What a signal does is the shared hook's
 * (`useRushBidVoteLive`); this binds it to the phone's client, for a signed-in
 * member of a chapter with Recruitment on. A council votes on no bids.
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
import { resolveTenantKind } from "@/lib/tenant-kind";
import { useIsApiAuthenticated } from "@/lib/use-is-api-authenticated";

const attach: RushBidVoteAttach = (topic, configure, options) => {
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
    attach,
    enabled:
      signedIn &&
      resolveTenantKind({ current: chapter }) === "chapter" &&
      isModuleEnabled(chapter?.enabled_modules, "rush"),
  });
}
