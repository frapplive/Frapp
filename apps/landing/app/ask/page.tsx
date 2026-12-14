import type { Metadata } from "next";
import { FeaturePage } from "../../components/feature/feature-page";
import { FEATURE_PAGES } from "../../components/feature/feature-pages";
import { routeMetadata } from "../../lib/route-metadata";

const copy = FEATURE_PAGES.ask;

export const metadata: Metadata = routeMetadata({
  title: "Ask your chapter anything · Frapp",
  description: `Ask your fraternity or sorority chapter anything. ${copy.sub}`,
  path: "/ask",
});

/** The Ask feature page, from the canvas's `Ask` board. */
export default function AskPage() {
  return <FeaturePage feature="ask" />;
}
