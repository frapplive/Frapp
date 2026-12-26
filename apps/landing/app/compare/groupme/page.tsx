import type { Metadata } from "next";
import { ComparePage } from "../../../components/compare/compare-page";
import { routeMetadata } from "../../../lib/route-metadata";
import { ROUTES } from "../../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "Frapp vs GroupMe for your fraternity or sorority",
  description:
    "How Frapp and GroupMe compare for a fraternity or sorority chapter. Frapp is a group chat with your meetings, tasks and files in it.",
  path: ROUTES.compareGroupMe,
});

/** Frapp and GroupMe, side by side. */
export default function CompareGroupMePage() {
  return <ComparePage other="groupme" />;
}
