import type { Metadata } from "next";
import { FeaturePage } from "../../components/feature/feature-page";
import { FEATURE_PAGES } from "../../components/feature/feature-pages";
import { routeMetadata } from "../../lib/route-metadata";

const copy = FEATURE_PAGES.chat;

export const metadata: Metadata = routeMetadata({
  title: "Chapter chat for fraternities and sororities · Frapp",
  description: `Chapter chat for fraternities and sororities. ${copy.sub}`,
  path: "/chat",
});

/** The Chat feature page, from the canvas's `Chat` board. */
export default function ChatPage() {
  return <FeaturePage feature="chat" />;
}
