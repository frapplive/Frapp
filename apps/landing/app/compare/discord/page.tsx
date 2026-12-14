import type { Metadata } from "next";
import { COMPARE_PAGES, ComparePage } from "../../../components/compare/compare-page";
import { routeMetadata } from "../../../lib/route-metadata";

const page = COMPARE_PAGES.discord;

export const metadata: Metadata = routeMetadata({
  title: "Frapp vs Discord for your fraternity or sorority",
  description: `How Frapp and Discord compare for a fraternity or sorority chapter. ${page.lead}`,
  path: "/compare/discord",
});

/** Frapp and Discord, side by side (#6538). */
export default function CompareDiscordPage() {
  return <ComparePage other="discord" />;
}
