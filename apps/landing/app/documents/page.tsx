import type { Metadata } from "next";
import { FeaturePage } from "../../components/feature/feature-page";
import { FEATURE_PAGES } from "../../components/feature/feature-pages";
import { routeMetadata } from "../../lib/route-metadata";

const copy = FEATURE_PAGES.documents;

export const metadata: Metadata = routeMetadata({
  title: "Chapter documents · Frapp",
  description: `Documents for fraternity and sorority chapters. ${copy.sub}`,
  path: "/documents",
});

/** The Documents feature page, from the canvas's `Documents` board. */
export default function DocumentsPage() {
  return <FeaturePage feature="documents" />;
}
