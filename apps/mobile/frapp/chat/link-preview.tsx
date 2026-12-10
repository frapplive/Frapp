import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { linkPreviewSiteLabel } from "@repo/chat-core/links";
import type { LinkPreview } from "@repo/chat-core/types";
import { useLinkPreviewImage } from "@repo/hooks";
import {
  videoEmbedIsPortrait,
  videoEmbedPlayerUrl,
  videoEmbedProviderName,
  type VideoEmbed,
} from "@repo/validation";
import { openMessageLink } from "@/lib/chat/open-link";
import { PLAYER_REFERRER, stayOnPlayer } from "@/lib/chat/video-player";
import { loadWebView } from "@/lib/webview";
import { color, opacity, radius, size, space, text } from "../theme";
import { Symbol } from "../ui/symbol";

/** The Open Graph image's shape, held before it loads so the row never jumps. */
const OG_SHAPE = 1.91;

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
  const image = useLinkPreviewImage(
    channelId,
    messageId,
    preview.url,
    preview.has_image,
  );
  const imageUrl = image.data ?? null;
  const showImage = preview.has_image && (image.isPending || !!imageUrl);
  const site = linkPreviewSiteLabel(preview);
  const openLink = () =>
    void openMessageLink(preview.url, { dashboardLinksInApp: true });
  const label = preview.title ? `${preview.title}, ${site}` : site;
  const words = (
    <>
      <Text style={styles.site} numberOfLines={1}>
        {site}
      </Text>
      {preview.title ? (
        <Text style={styles.title} numberOfLines={2}>
          {preview.title}
        </Text>
      ) : null}
      {preview.description ? (
        <Text style={styles.description} numberOfLines={2}>
          {preview.description}
        </Text>
      ) : null}
    </>
  );
  // A video's card is two controls side by side, the link and the player,
  // never one inside the other: a pressable around the player would take
  // its taps and hide its play button from a screen reader.
  if (preview.embed) {
    return (
      <View testID="link-preview-card" style={styles.block}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={label}
          onPress={openLink}
          onLongPress={onLongPress}
          style={({ pressed }) => [styles.words, pressed && styles.pressed]}
        >
          {words}
        </Pressable>
        <VideoEmbedBox
          embed={preview.embed}
          url={preview.url}
          title={preview.title}
          imageUrl={showImage ? imageUrl : null}
          messageId={messageId}
          onLongPress={onLongPress}
        />
      </View>
    );
  }
  return (
    <Pressable
      testID="link-preview-card"
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={openLink}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.block, pressed && styles.pressed]}
    >
      {words}
      {showImage ? (
        <View style={styles.image} testID="link-preview-image">
          {imageUrl ? (
            <Image
              source={{ uri: imageUrl }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              cachePolicy="disk"
              recyclingKey={messageId}
              accessibilityIgnoresInvertColors
            />
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}

function VideoEmbedBox({
  embed,
  url,
  title,
  imageUrl,
  messageId,
  onLongPress,
}: {
  embed: VideoEmbed;
  url: string;
  title: string | null;
  imageUrl: string | null;
  messageId: string;
  onLongPress?: () => void;
}) {
  const [playing, setPlaying] = useState(false);
  const provider = videoEmbedProviderName(embed.provider);
  const box = [
    styles.video,
    videoEmbedIsPortrait(embed.provider) ? styles.portrait : styles.landscape,
  ];
  const webView = playing ? loadWebView() : null;
  if (webView) {
    const { WebView } = webView;
    return (
      // Claims the touch, so a tap on the player's controls never reaches
      // the row's own press and press-and-hold.
      <View
        style={box}
        testID="link-preview-player"
        onStartShouldSetResponder={() => true}
      >
        <WebView
          source={{
            uri: videoEmbedPlayerUrl(embed),
            headers: { Referer: PLAYER_REFERRER },
          }}
          style={StyleSheet.absoluteFill}
          // Every request reaches `stayOnPlayer`, the one gate.
          originWhitelist={["*"]}
          onShouldStartLoadWithRequest={(request) =>
            stayOnPlayer(request, embed)
          }
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
          javaScriptCanOpenWindowsAutomatically={false}
          setSupportMultipleWindows={false}
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          incognito
          bounces={false}
          scrollEnabled={false}
        />
      </View>
    );
  }
  return (
    <Pressable
      testID="link-preview-play"
      accessibilityRole="button"
      accessibilityLabel={title ? `Play ${title}` : `Play ${provider} video`}
      onPress={() => {
        if (loadWebView()) setPlaying(true);
        else void openMessageLink(url);
      }}
      onLongPress={onLongPress}
      style={box}
    >
      {imageUrl ? (
        <Image
          source={{ uri: imageUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="disk"
          recyclingKey={messageId}
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <View style={styles.play}>
        <Symbol name="play" tint={color.text} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: {
    alignSelf: "stretch",
    maxWidth: size.sidePane,
    marginTop: space[1.5],
    backgroundColor: color.float,
    borderRadius: radius.control,
    borderLeftWidth: 2,
    borderLeftColor: color.lineStrong,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    gap: space[0.5],
  },
  words: { gap: space[0.5] },
  pressed: { opacity: opacity.pressed },
  site: { ...text("small"), color: color.textMuted },
  title: { ...text("meta", "semibold"), color: color.text },
  description: { ...text("small"), color: color.textMuted },
  image: {
    marginTop: space[1.5],
    width: "100%",
    aspectRatio: OG_SHAPE,
    borderRadius: radius.control,
    overflow: "hidden",
    backgroundColor: color.fillHover,
  },
  video: {
    marginTop: space[1.5],
    borderRadius: radius.control,
    overflow: "hidden",
    backgroundColor: color.fillHover,
    alignItems: "center",
    justifyContent: "center",
  },
  landscape: { width: "100%", aspectRatio: 16 / 9 },
  // A reel or a TikTok is tall: narrower than the row, so a whole one fits.
  portrait: { width: "70%", aspectRatio: 9 / 16 },
  play: {
    width: size.controlLarge,
    height: size.controlLarge,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    // A floating disc in the theme's own pair, legible over any thumbnail.
    backgroundColor: color.float,
  },
});
