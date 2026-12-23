"use client";

import { useReturnedToken } from "../../recruitment/public/fragment-token";
import { BID_RETURN_KEY, BidFlow, BidHolding } from "./bid-flow";

/**
 * `/bid` in the new Frapp (Cutover 4.3, #6561): the bid link's token rides
 * the fragment (`/bid#<token>`), which no server sees, as the paper bid's
 * confirm link's does. Back from Apple or Google, whose return keeps no
 * fragment, the token a sign-in left aside is put back. No token: the
 * signed-in account's own open bids. Keyed by the token, so another link
 * starts fresh.
 */
export function BidPage() {
  const token = useReturnedToken(BID_RETURN_KEY);
  if (token === undefined) return <BidHolding />;
  return <BidFlow key={token ?? "mine"} token={token} />;
}
