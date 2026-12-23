import { useLocalSearchParams } from "expo-router";
import { BidVoteScreen } from "@/frapp/recruitment/bid-vote-screen";
import { BID_VOTE_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** The chapter's vote on bids (#7674): `/bid-vote?vote=<id>`. */
export default function NewFrappBidVote() {
  const params = useLocalSearchParams<{
    [BID_VOTE_PARAM]?: string | string[];
  }>();
  const voteId = firstParam(params[BID_VOTE_PARAM]) || null;
  return <BidVoteScreen key={voteId} voteId={voteId} />;
}
