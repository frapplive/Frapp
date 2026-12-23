import { useLocalSearchParams } from "expo-router";
import { RUSH_BID_VOTE_WORDS } from "@repo/hooks/rush-bid-vote-words";
import { BidVoteScreen } from "@/frapp/recruitment/bid-vote-screen";
import { BID_VOTE_PARAM } from "@/frapp/shell/places";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/** The chapter's vote on bids (#7674): `/bid-vote?vote=<id>`. */
export default function NewFrappBidVote() {
  const params = useLocalSearchParams<{
    [BID_VOTE_PARAM]?: string | string[];
  }>();
  const voteId = firstParam(params[BID_VOTE_PARAM]);
  if (!voteId) return <EmptyLine line={RUSH_BID_VOTE_WORDS.unavailable} />;
  return <BidVoteScreen key={voteId} voteId={voteId} />;
}
