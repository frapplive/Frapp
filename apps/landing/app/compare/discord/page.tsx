import type { Metadata } from "next";
import { ComparePage } from "../../../components/compare/compare-page";
import { routeMetadata } from "../../../lib/route-metadata";
import { ROUTES } from "../../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "Frapp vs Discord for your fraternity or sorority",
  description:
    "How Frapp and Discord compare for a fraternity or sorority chapter. Frapp is a group chat with your meetings, tasks and files in it.",
  path: ROUTES.compareDiscord,
});

/** Frapp and Discord, side by side. */
export default function CompareDiscordPage() {
  return <ComparePage other="discord" />;
}
