import type { Metadata } from "next";
import { BidNightPage } from "@/frapp/recruitment/bid-night-page";

export const metadata: Metadata = { title: "Bid night" };

/**
 * Bid night (Cutover 4.3, #6561), served at `/bid-night` to a browser
 * previewing the new app: the 16:9 page a recruitment chair puts on the
 * projector, counts only.
 */
export default function NewFrappBidNightPage() {
  return <BidNightPage />;
}
