import type { Metadata } from "next";
import { headers } from "next/headers";
import { FindPage } from "@/frapp/start/find/find-page";
import { FirstFind } from "@/frapp/start/find/first-find";
import {
  isLinkPreviewer,
  joinPreviewMetadata,
  originFromHeaders,
} from "@/frapp/start/invite/invite-preview";
import { JoinPage } from "@/frapp/start/invite/join-page";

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

/** An invite's own house, or Find your chapter for someone without one. */
export default function NewFrappJoinPage() {
  return (
    <JoinPage
      find={
        <FirstFind>
          <FindPage />
        </FirstFind>
      }
    />
  );
}
