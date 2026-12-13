import type { Metadata } from "next";
import { headers } from "next/headers";
import {
  joinPreviewMetadata,
  originFromHeaders,
} from "@/frapp/onboarding/join/invite-preview";
import JoinPageClient from "./join-page-client";

/**
 * `/join` (today's app). A server page only so an invite link carries its
 * preview: link crawlers (GroupMe, iMessage) never have the new Frapp's
 * cookie, so this is the page they read (#6562). The page itself is
 * `join-page-client.tsx`, unchanged.
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  return joinPreviewMetadata(searchParams, async () =>
    originFromHeaders(await headers()),
  );
}

export default function JoinPage() {
  return <JoinPageClient />;
}
