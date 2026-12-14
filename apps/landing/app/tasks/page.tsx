import type { Metadata } from "next";
import { FeaturePage } from "../../components/feature/feature-page";
import { FEATURE_PAGES } from "../../components/feature/feature-pages";
import { routeMetadata } from "../../lib/route-metadata";

const copy = FEATURE_PAGES.tasks;

export const metadata: Metadata = routeMetadata({
  title: "Chapter tasks · Frapp",
  description: `Tasks for fraternity and sorority chapters. ${copy.sub}`,
  path: "/tasks",
});

/** The Tasks feature page, from the canvas's `Tasks` board. */
export default function TasksPage() {
  return <FeaturePage feature="tasks" />;
}
