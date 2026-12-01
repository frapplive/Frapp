"use client";

import { useState } from "react";
import { linkPreviewSiteLabel } from "@repo/chat-core/links";
import type { LinkPreview } from "@repo/chat-core/types";
import { useLinkPreviewImage } from "@repo/hooks";
import {
  videoEmbedIsPortrait,
  videoEmbedPlayerUrl,
  videoEmbedProviderName,
  type VideoEmbed,
} from "@repo/validation";
import { PlayGlyph } from "@/components/chat/chat-glyphs";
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
 *
 * A YouTube, Instagram or TikTok link's card (#6410) shows the thumbnail
 * with a play button in the video's own shape instead, and a click swaps in
 * the provider's player, in the row: see `LinkPreviewVideo`.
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
      {preview.title ? (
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
      ) : null}
      {preview.description ? (
        <p className="mt-0.5 line-clamp-2 break-words text-caption text-muted-foreground">
          {preview.description}
        </p>
      ) : null}
      {preview.embed ? (
        <LinkPreviewVideo
          embed={preview.embed}
          title={preview.title}
          imageUrl={showImage ? imageUrl : null}
        />
      ) : showImage ? (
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

/** The iframe's permissions: play, full screen, and the player's own links. */
const PLAYER_ALLOW =
  "autoplay; encrypted-media; picture-in-picture; fullscreen";
const PLAYER_SANDBOX =
  "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox";

/**
 * A video link's thumbnail and play button, then its player (#6410), the way
 * Discord and Slack play a YouTube link in place.
 *
 * Nothing loads from the provider until the click: the thumbnail is the API's
 * copy, and the iframe is drawn only once the member asks for it, so scrolling
 * past a reel tells Meta, TikTok or Google nothing. The player's address is
 * built from the card's provider and id (`videoEmbedPlayerUrl`), never from
 * the posted link, and the web app's `frame-src` allows only those players.
 * The box keeps the video's shape (16:9, or 9:16 for a reel or a TikTok)
 * before and after, so the row doesn't move when it starts.
 */
function LinkPreviewVideo({
  embed,
  title,
  imageUrl,
}: {
  embed: VideoEmbed;
  title: string | null;
  imageUrl: string | null;
}) {
  const [playing, setPlaying] = useState(false);
  const provider = videoEmbedProviderName(embed.provider);
  const box = cn(
    "relative mt-2 block w-full overflow-hidden rounded-xs bg-card",
    videoEmbedIsPortrait(embed.provider)
      ? "aspect-[9/16] max-w-[280px]"
      : "aspect-video max-w-[360px]",
  );

  if (playing) {
    return (
      <div className={box} data-slot="link-preview-player">
        <iframe
          src={videoEmbedPlayerUrl(embed)}
          title={title ? `${provider} video: ${title}` : `${provider} video`}
          allow={PLAYER_ALLOW}
          allowFullScreen
          sandbox={PLAYER_SANDBOX}
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 h-full w-full border-0"
        />
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => setPlaying(true)}
      aria-label={title ? `Play ${title}` : `Play ${provider} video`}
      className={cn(box, "group cursor-pointer", FOCUS_RING)}
      data-slot="link-preview-play"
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
      <span className="absolute inset-0 m-auto flex size-12 items-center justify-center rounded-full bg-black/55 text-white transition-colors group-hover:bg-black/70">
        <PlayGlyph className="size-6" />
      </span>
    </button>
  );
}
