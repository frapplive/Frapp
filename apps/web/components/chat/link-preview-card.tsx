"use client";

import { linkPreviewSiteLabel } from "@repo/chat-core/links";
import type { LinkPreview } from "@repo/chat-core/types";
import { useLinkPreviewImage } from "@repo/hooks";
import { FOCUS_RING } from "@/components/ui/focus";
import { cn } from "@/lib/utils";

export interface LinkPreviewCardProps {
  preview: LinkPreview;
  channelId: string;
  messageId: string;
  className?: string;
}

/**
 * A message's link preview card (#4806, `spec/behavior/chat/README.md`
 * § Link previews and embeds): the site's name, the page's title as the link,
 * up to two lines of its description, and its image below, the way Slack and
 * Discord unfurl a link and iMessage previews one.
 *
 * Everything here was read by the API, never by this browser: the image is
 * the API's copy in Chat's private storage, signed for this read, so opening
 * a channel tells no linked site who is reading. The image box is laid out
 * at the Open Graph shape (1.91:1) before it loads, so the row never jumps,
 * and a card whose image can't be signed simply has none.
 *
 * The same left rule and `--popover` block the forwarded card draws, so it
 * reads as something carried into the row rather than the sender's words.
 */
export function LinkPreviewCard({
  preview,
  channelId,
  messageId,
  className,
}: LinkPreviewCardProps) {
  const image = useLinkPreviewImage(
    channelId,
    messageId,
    preview.url,
    preview.has_image,
  );
  const imageUrl = image.data ?? null;
  // The box is held while the image's URL is on its way, so the row doesn't
  // jump; once it is known there is none to show (signing failed, or the
  // read failed), the card simply has no image.
  const showImage = preview.has_image && (image.isPending || !!imageUrl);
  const site = linkPreviewSiteLabel(preview);

  return (
    <div
      data-slot="link-preview-card"
      className={cn(
        "mt-1 min-w-0 max-w-md rounded-xs border-l-2 border-border bg-popover px-3 py-2",
        className,
      )}
    >
      <div className="truncate text-caption text-muted-foreground">{site}</div>
      <a
        href={preview.url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          "line-clamp-2 break-words text-label font-semibold text-foreground underline-offset-2 hover:underline",
          FOCUS_RING,
        )}
      >
        {preview.title}
      </a>
      {preview.description ? (
        <p className="mt-0.5 line-clamp-2 break-words text-caption text-muted-foreground">
          {preview.description}
        </p>
      ) : null}
      {showImage ? (
        <a
          href={preview.url}
          target="_blank"
          rel="noopener noreferrer"
          tabIndex={-1}
          aria-hidden="true"
          className="mt-2 block aspect-[1.91/1] w-full max-w-[360px] overflow-hidden rounded-xs bg-card"
          data-slot="link-preview-image"
        >
          {imageUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element -- a signed URL into Chat's private storage; next/image would proxy it through the web host */
            <img
              src={imageUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          ) : null}
        </a>
      ) : null}
    </div>
  );
}
