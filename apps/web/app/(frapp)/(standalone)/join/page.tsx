import type { Metadata } from "next";
import { headers } from "next/headers";
import { JoinPage } from "@/frapp/onboarding/join/join-page";
import {
  isLinkPreviewer,
  joinPreviewMetadata,
  originFromHeaders,
} from "@/frapp/onboarding/join/invite-preview";

/**
 * The tab's title, and with an invite in the URL the link's preview (#6562),
 * as today's `/join` sets it, so the preview holds whichever page serves.
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const requestHeaders = await headers();
  return joinPreviewMetadata(
    searchParams,
    async () => originFromHeaders(requestHeaders),
    { title: "Join your chapter" },
    { fetchPreview: isLinkPreviewer(requestHeaders) },
  );
}

/**
 * Joining in the new Frapp (Cutover 4.2, #6560), served at `/join` to a
 * browser previewing the new app: an invite's house, or Find your chapter
 * (#8311), the page for an account with no chapter.
 */
export default function NewFrappJoinPage() {
  return <JoinPage />;
}
