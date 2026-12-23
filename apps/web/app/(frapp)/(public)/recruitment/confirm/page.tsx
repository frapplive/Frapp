import type { Metadata } from "next";
import {
  BID_LINK_WORDS,
  BidLinkPage,
} from "@/frapp/recruitment/public/bid-link-page";

export const metadata: Metadata = { title: BID_LINK_WORDS.title };

/** Where the link in an old bid confirmation email lands. */
export default function Page() {
  return <BidLinkPage />;
}
