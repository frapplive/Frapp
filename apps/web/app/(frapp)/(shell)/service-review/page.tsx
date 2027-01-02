import type { Metadata } from "next";
import { shellPage } from "@/frapp/shell/pages";
import { ServiceReviewPage } from "@/frapp/settings/service-review-page";

const PATH = "/service-review";

export const metadata: Metadata = { title: shellPage(PATH).title };

/**
 * The service hours waiting for an approver, beside the page they were pressed
 * on: a conversation's card, or the bell.
 */
export default function FrappServiceReviewPage() {
  return <ServiceReviewPage />;
}
