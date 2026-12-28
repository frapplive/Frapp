"use client";

import { useState } from "react";
import type { LinkPreview } from "@repo/chat-core/types";
import { useLinkPreviewImage } from "@repo/hooks";
import {
  linkPreviewSiteLabel,
  videoEmbedIsPortrait,
  videoEmbedPlayerUrl,
  videoEmbedProviderName,
  VIDEO_PLAYER_ALLOW,
  VIDEO_PLAYER_SANDBOX,
  type VideoEmbed,
} from "@repo/validation";
import { LinkCard } from "@repo/ui/web/link-card";

/**
 * A message's link card (#4806, `spec/behavior/chat/README.md` § Link
 * previews and embeds), the new look's port of today's `LinkPreviewCard`:
 * the site's name, the page's title as the link, two lines of its
 * description and its image, under the words, the way Slack and Discord
 * unfurl a link. Everything was read by the API, never by this browser: the
 * image is the API's copy, signed for this read (`useLinkPreviewImage`).
 *
 * A YouTube, Instagram or TikTok link (#6410) shows its thumbnail with a
 * play button in the video's own shape, and a click swaps in the provider's
 * player in the row. Nothing loads from the provider before that click.
 */
export function LinkPreviewCard({
  preview,
  channelId,
  messageId,
}: {
  preview: LinkPreview;
  channelId: string;
  messageId: string;
}) {
  const [playing, setPlaying] = useState(false);
  const image = useLinkPreviewImage(
    channelId,
    messageId,
    preview.url,
    preview.has_image,
  );
  const imageUrl = image.data ?? null;
  // Held while its address is on the way; once none can be had, no image.
  const showImage = preview.has_image && (image.isPending || !!imageUrl);
  const { embed, title } = preview;
  const provider = embed ? videoEmbedProviderName(embed.provider) : "";
  return (
    <LinkCard
      href={preview.url}
      site={linkPreviewSiteLabel(preview)}
      title={title}
      about={preview.description}
      picture={
        !showImage ? undefined : imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- a signed URL into Chat's private storage; next/image would proxy it through the web host.
          <img
            src={imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="fr:block fr:size-full fr:object-cover"
          />
        ) : null
      }
      video={
        embed
          ? {
              portrait: videoEmbedIsPortrait(embed.provider),
              says: title ? `Play ${title}` : `Play ${provider} video`,
              onPlay: () => setPlaying(true),
              player: playing ? (
                <Player
                  embed={embed}
                  says={
                    title ? `${provider} video: ${title}` : `${provider} video`
                  }
                />
              ) : null,
            }
          : undefined
      }
    />
  );
}

/**
 * The provider's player (#6410). Its address is built from the card's provider
 * and id (`videoEmbedPlayerUrl`), never from the posted link, and the web
 * app's `frame-src` allows only those players.
 */
function Player({ embed, says }: { embed: VideoEmbed; says: string }) {
  return (
    <iframe
      src={videoEmbedPlayerUrl(embed)}
      // An iframe's title is its accessible name (WCAG 4.1.2), not a hover box.
      // eslint-disable-next-line no-restricted-syntax
      title={says}
      allow={VIDEO_PLAYER_ALLOW}
      allowFullScreen
      sandbox={VIDEO_PLAYER_SANDBOX}
      referrerPolicy="strict-origin-when-cross-origin"
      className="fr:block fr:size-full fr:border-0"
    />
  );
}
