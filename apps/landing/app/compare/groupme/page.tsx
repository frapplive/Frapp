import type { Metadata } from "next";
import { COMPARE_PAGES, ComparePage } from "../../../components/compare/compare-page";
import { routeMetadata } from "../../../lib/route-metadata";

const page = COMPARE_PAGES.groupme;

export const metadata: Metadata = routeMetadata({
  title: "Frapp vs GroupMe for your fraternity or sorority",
  description: `How Frapp and GroupMe compare for a fraternity or sorority chapter. ${page.lead}`,
  path: "/compare/groupme",
});

/** Frapp and GroupMe, side by side (#6538). */
export default function CompareGroupMePage() {
  return <ComparePage other="groupme" />;
}
