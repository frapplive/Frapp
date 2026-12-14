import type { Metadata } from "next";
import { FeaturePage } from "../../components/feature/feature-page";
import { FEATURE_PAGES } from "../../components/feature/feature-pages";
import { routeMetadata } from "../../lib/route-metadata";

const copy = FEATURE_PAGES.events;

export const metadata: Metadata = routeMetadata({
  title: "Chapter events and attendance · Frapp",
  description: `Events and attendance for fraternity and sorority chapters. ${copy.sub}`,
  path: "/events",
});

/** The Events feature page, from the canvas's `Events` board. */
export default function EventsPage() {
  return <FeaturePage feature="events" />;
}
