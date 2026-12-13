import type { Metadata } from "next";
import { BidPage } from "@/frapp/onboarding/bid/bid-page";

export const metadata: Metadata = { title: "Your bid" };

/**
 * A bid in the new Frapp (Cutover 4.3, #6561), served at `/bid` to a
 * browser previewing the new app: the bid link's house before and after
 * sign-in, Hold to accept and Say no, and the welcome after a yes.
 */
export default function NewFrappBidPage() {
  return <BidPage />;
}
