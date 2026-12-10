"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import { linkPreviewSiteLabel } from "@repo/chat-core/links";
import type { LinkPreview } from "@repo/chat-core/types";
import { useLinkPreviewImage } from "@repo/hooks";
import { size } from "@repo/theme/tokens";
import {
  videoEmbedIsPortrait,
  videoEmbedPlayerUrl,
  videoEmbedProviderName,
  type VideoEmbed,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";

/** The Open Graph image's shape, held before it loads so the row never jumps. */
const OG_SHAPE = 1.91;
const BOX_CLASS =
  "fr:mt-2 fr:block fr:w-full fr:overflow-hidden fr:rounded-tile fr:bg-fill-hover";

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
  const image = useLinkPreviewImage(
    channelId,
    messageId,
    preview.url,
    preview.has_image,
  );
  const imageUrl = image.data ?? null;
  // Held while its address is on the way; once none can be had, no image.
  const showImage = preview.has_image && (image.isPending || !!imageUrl);
  return (
    <div
      data-slot="link-preview-card"
      // No wider than the pane beside a conversation, as today's card.
      style={{ maxWidth: size.sidePane }}
      className="fr:mt-1.5 fr:min-w-0 fr:rounded-control fr:border-l-2 fr:border-line-strong fr:bg-float fr:px-3 fr:py-2"
    >
      <div className="fr:truncate fr:text-small fr:text-text-muted">
        {linkPreviewSiteLabel(preview)}
      </div>
      {preview.title ? (
        <a
          href={preview.url}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "fr:line-clamp-2 fr:text-meta fr:font-semibold fr:break-words fr:text-text fr:underline-offset-2 fr:hover:underline",
            FOCUS_CLASS,
          )}
        >
          {preview.title}
        </a>
      ) : null}
      {preview.description ? (
        <p className="fr:m-0 fr:mt-0.5 fr:line-clamp-2 fr:text-small fr:break-words fr:text-text-muted">
          {preview.description}
        </p>
      ) : null}
      {preview.embed ? (
        <VideoEmbedBox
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
          data-slot="link-preview-image"
          className={BOX_CLASS}
          style={{ aspectRatio: OG_SHAPE, maxWidth: size.photoAlone }}
        >
          {imageUrl ? <PreviewImage src={imageUrl} /> : null}
        </a>
      ) : null}
    </div>
  );
}

function PreviewImage({ src }: { src: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a signed URL into Chat's private storage; next/image would proxy it through the web host.
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      className="fr:block fr:h-full fr:w-full fr:object-cover"
    />
  );
}

/** The iframe's permissions: play, full screen, and the player's own links. */
const PLAYER_ALLOW =
  "autoplay; encrypted-media; picture-in-picture; fullscreen";
const PLAYER_SANDBOX =
  "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox";

/**
 * A video link's thumbnail and play button, then its player (#6410). The
 * player's address is built from the card's provider and id
 * (`videoEmbedPlayerUrl`), never from the posted link, and the web app's
 * `frame-src` allows only those players. 16:9, or 9:16 for a reel or a
 * TikTok, before and after, so the row doesn't move when it starts.
 */
function VideoEmbedBox({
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
  const portrait = videoEmbedIsPortrait(embed.provider);
  const shape = {
    aspectRatio: portrait ? 9 / 16 : 16 / 9,
    maxWidth: portrait ? size.photoAlone * 0.75 : size.photoAlone,
  };
  if (playing) {
    return (
      <div
        data-slot="link-preview-player"
        className={cn(BOX_CLASS, "fr:relative")}
        style={shape}
      >
        <iframe
          src={videoEmbedPlayerUrl(embed)}
          // An iframe's title is its accessible name (WCAG 4.1.2), not a hover box.
          // eslint-disable-next-line no-restricted-syntax
          title={title ? `${provider} video: ${title}` : `${provider} video`}
          allow={PLAYER_ALLOW}
          allowFullScreen
          sandbox={PLAYER_SANDBOX}
          referrerPolicy="strict-origin-when-cross-origin"
          className="fr:absolute fr:inset-0 fr:h-full fr:w-full fr:border-0"
        />
      </div>
    );
  }
  return (
    <button
      type="button"
      data-slot="link-preview-play"
      onClick={() => setPlaying(true)}
      aria-label={title ? `Play ${title}` : `Play ${provider} video`}
      className={cn(
        BOX_CLASS,
        "fr:group/play fr:relative fr:cursor-pointer fr:border-0 fr:p-0",
        FOCUS_CLASS,
      )}
      style={shape}
    >
      {imageUrl ? <PreviewImage src={imageUrl} /> : null}
      <span className="fr:absolute fr:inset-0 fr:m-auto fr:flex fr:size-control-large fr:items-center fr:justify-center fr:rounded-full fr:bg-float fr:text-text fr:shadow-bar">
        <Play aria-hidden="true" className="fr:size-icon-large" />
      </span>
    </button>
  );
}
