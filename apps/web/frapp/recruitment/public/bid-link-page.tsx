import { PublicNotice } from "./public-header";

export const BID_LINK_WORDS = {
  title: "Ask the chapter about your bid",
  line: "Bids don't go through Frapp anymore.",
} as const;

/**
 * Where an emailed bid link lands, at `/bid` and `/recruitment/confirm`.
 * Inboxes still hold those links, so they answer in words. It reads no token
 * and calls nothing.
 */
export function BidLinkPage() {
  return (
    <PublicNotice title={BID_LINK_WORDS.title} body={BID_LINK_WORDS.line} />
  );
}
