"use client";

import { useEffect, useState } from "react";
import { useFragmentToken } from "../../recruitment/public/fragment-token";
import { BidFlow, BidHolding, takeRememberedBidToken } from "./bid-flow";

/**
 * `/bid` in the new Frapp (Cutover 4.3, #6561): the bid link's token rides
 * the fragment (`/bid#<token>`), which no server sees, as the paper bid's
 * confirm link's does. Back from Apple or Google, whose return keeps no
 * fragment, the token a sign-in left aside is put back. No token: the
 * signed-in account's own open bids. Keyed by the token, so another link
 * starts fresh.
 */
export function BidPage() {
  const fragment = useFragmentToken({ drop: false });
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (fragment === undefined) return;
    const remembered = fragment ?? takeRememberedBidToken();
    if (!fragment && remembered) {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${window.location.search}#${remembered}`,
      );
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the fragment is read after the first paint
    setToken(remembered);
  }, [fragment]);
  if (token === undefined) return <BidHolding />;
  return <BidFlow key={token ?? "mine"} token={token} />;
}
