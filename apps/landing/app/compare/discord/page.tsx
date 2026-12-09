import type { Metadata } from "next";
import { COMPARE_PAGES, ComparePage } from "../../../components/compare/compare-page";
import { routeMetadata } from "../../../lib/route-metadata";

const page = COMPARE_PAGES.discord;

export const metadata: Metadata = routeMetadata({
  title: "Frapp and Discord · Frapp",
  description: page.lead,
  path: "/compare/discord",
});

/** Frapp and Discord, side by side (#6538). */
export default function CompareDiscordPage() {
  return <ComparePage other="discord" />;
}
