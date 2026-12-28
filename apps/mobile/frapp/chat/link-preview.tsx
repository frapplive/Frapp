import { useState } from "react";
import { StyleSheet } from "react-native";
import { Image } from "expo-image";
import type { LinkPreview } from "@repo/chat-core/types";
import { useLinkPreviewImage } from "@repo/hooks";
import {
  linkPreviewSiteLabel,
  videoEmbedIsPortrait,
  videoEmbedPlayerUrl,
  videoEmbedProviderName,
} from "@repo/validation";
import { openMessageLink } from "@/lib/chat/open-link";
import {
  PLAYER_REFERRER,
  PLAYER_WEBVIEW_SETTINGS,
  stayOnPlayer,
} from "@/lib/chat/video-player";
import { loadWebView } from "@/lib/webview";
import { LinkCard } from "@repo/ui/phone/link-card";

/**
 * A message's link card on the phone (#4806, `spec/behavior/chat/README.md`
 * § Link previews and embeds), web's `LinkPreviewCard` in the new look and
 * the port of today's phone card: the site, the page's title, two lines of
 * its description and its image, under the words, as iMessage and WhatsApp
 * preview a link. A tap opens the link; press and hold is the row's.
 *
 * A YouTube, Instagram or TikTok link (#6410) shows its thumbnail with a
 * play button in the video's own shape, and a tap plays the provider's
 * player in the row. Nothing loads from the provider before that tap, and
 * the player's WebView stays on the player (`stayOnPlayer`). Without a
 * native WebView, the tap opens the link instead.
 */
export function LinkPreviewCard({
  preview,
  channelId,
  messageId,
  onLongPress,
}: {
  preview: LinkPreview;
  channelId: string;
  messageId: string;
  onLongPress?: () => void;
}) {
  const [playing, setPlaying] = useState(false);
  const image = useLinkPreviewImage(
    channelId,
    messageId,
    preview.url,
    preview.has_image,
  );
  const imageUrl = image.data ?? null;
  const showImage = preview.has_image && (image.isPending || !!imageUrl);
  const { embed, title, url } = preview;
  const webView = playing ? loadWebView() : null;
  const play = () => {
    if (loadWebView()) setPlaying(true);
    else void openMessageLink(url);
  };
  return (
    <LinkCard
      site={linkPreviewSiteLabel(preview)}
      title={title}
      about={preview.description}
      onOpen={() => void openMessageLink(url, { dashboardLinksInApp: true })}
      onLongPress={onLongPress}
      picture={
        !showImage ? undefined : imageUrl ? (
          <Image
            source={{ uri: imageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="disk"
            recyclingKey={messageId}
            accessibilityIgnoresInvertColors
          />
        ) : null
      }
      video={
        embed
          ? {
              portrait: videoEmbedIsPortrait(embed.provider),
              says: title
                ? `Play ${title}`
                : `Play ${videoEmbedProviderName(embed.provider)} video`,
              onPlay: play,
              player: webView ? (
                <webView.WebView
                  source={{
                    uri: videoEmbedPlayerUrl(embed),
                    headers: { Referer: PLAYER_REFERRER },
                  }}
                  style={StyleSheet.absoluteFill}
                  {...PLAYER_WEBVIEW_SETTINGS}
                  onShouldStartLoadWithRequest={(request) =>
                    stayOnPlayer(request, embed)
                  }
                />
              ) : null,
            }
          : undefined
      }
    />
  );
}
