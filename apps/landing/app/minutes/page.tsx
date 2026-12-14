import type { Metadata } from "next";
import { FeaturePage } from "../../components/feature/feature-page";
import { FEATURE_PAGES } from "../../components/feature/feature-pages";
import { routeMetadata } from "../../lib/route-metadata";

const copy = FEATURE_PAGES.minutes;

export const metadata: Metadata = routeMetadata({
  title: "Chapter meeting minutes · Frapp",
  description: `Meeting minutes for fraternity and sorority chapters. ${copy.sub}`,
  path: "/minutes",
});

/** The Minutes feature page, from the canvas's `Minutes` board. */
export default function MinutesPage() {
  return <FeaturePage feature="minutes" />;
}
