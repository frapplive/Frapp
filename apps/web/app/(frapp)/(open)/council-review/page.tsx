import type { Metadata } from "next";
import { COUNCIL_REVIEW_WORDS } from "@repo/validation";
import { CouncilReviewPage } from "@/frapp/council/council-review-page";

export const metadata: Metadata = { title: COUNCIL_REVIEW_WORDS.title };

/**
 * Where the Frapp team checks a new council (#8756), from the email it gets
 * about each one. Open to a signed-out browser, as `/bid` is, because the
 * link's token rides the fragment and the page asks for the sign-in itself.
 */
export default function NewFrappCouncilReviewPage() {
  return <CouncilReviewPage />;
}
