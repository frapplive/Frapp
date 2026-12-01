import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { linkPreviewSiteLabel } from "@repo/chat-core/links";
import type { LinkPreview } from "@repo/chat-core/types";
import { useLinkPreviewImage } from "@repo/hooks";
import { SignetTokens } from "@repo/theme/signet";
import {
  PRODUCTION_APP_ORIGIN,
  videoEmbedIsPlayerPage,
  videoEmbedIsPortrait,
  videoEmbedPlayerUrl,
  videoEmbedProviderName,
  type VideoEmbed,
} from "@repo/validation";
import { PlayGlyph } from "@/components/control-glyphs";
import { openMessageLink } from "@/lib/chat/open-link";
import { typeRole, useFrappTheme } from "@/lib/theme";
import { loadWebView, type WebViewNavigation } from "@/lib/webview";

export interface LinkPreviewCardProps {
  preview: LinkPreview;
  channelId: string;
  messageId: string;
  /** The row's long-press, since the card is its own pressable. */
  onLongPress?: () => void;
}

/**
 * A message's link preview card (#4806), web's `LinkPreviewCard` against
 * mobile tokens: the site's name, the page's title, up to two lines of its
 * description, and its image below. A tap opens the link the way a link in
 * the body does (`openMessageLink`); a long-press opens the message's
 * actions, as the other cards in a row do.
 *
 * Everything here was read by the API: the image is the API's copy in Chat's
 * private storage, signed for this read, so scrolling a channel tells no
 * linked site who is reading. Its box is laid out at the Open Graph shape
 * (1.91:1) before it loads, so the row never jumps.
 *
 * A YouTube, Instagram or TikTok link's card (#6410) shows the thumbnail
 * with a play button in the video's own shape instead, and a tap plays the
 * provider's player in the row: see `LinkPreviewVideo`.
 */
export function LinkPreviewCard({
  preview,
  channelId,
  messageId,
  onLongPress,
}: LinkPreviewCardProps) {
  const { tokens } = useFrappTheme();
  const styles = useMemo(() => createStyles(tokens), [tokens]);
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

  const openLink = () =>
    void openMessageLink(preview.url, { dashboardLinksInApp: true });
  const label = preview.title ? `${preview.title}, ${site}` : site;
  const text = (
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

  // A video's card is two controls, the link and the player, side by side
  // rather than one inside the other: a pressable around the player would
  // take its taps (open the link over a playing video) and hide its play
  // button from VoiceOver and TalkBack, which read a pressable as one element.
  if (preview.embed) {
    return (
      <View testID="link-preview-card" style={styles.block}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={label}
          onPress={openLink}
          onLongPress={onLongPress}
          style={({ pressed }) => [
            styles.textBlock,
            pressed ? styles.pressed : null,
          ]}
        >
          {text}
        </Pressable>
        <LinkPreviewVideo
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
      style={({ pressed }) => [styles.block, pressed ? styles.pressed : null]}
    >
      {text}
      {showImage ? (
        <View style={styles.imageBox} testID="link-preview-image">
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

/**
 * The page the player is loaded as coming from. YouTube's player refuses to
 * play (error 153) for a page that sends no referrer, which a WebView's first
 * load otherwise is; this is the web app, where the same player runs.
 */
const PLAYER_REFERRER = `${PRODUCTION_APP_ORIGIN}/`;

/**
 * A video link's thumbnail and play button, then its player (#6410), web's
 * `LinkPreviewVideo` on the phone.
 *
 * Nothing loads from the provider until the tap: the thumbnail is the API's
 * copy, and the WebView is mounted only once the member taps, so scrolling
 * past a reel tells Meta, TikTok or Google nothing. Its address is built from
 * the card's provider and id (`videoEmbedPlayerUrl`), never from the posted
 * link, and the WebView stays on the player's origin: any other page the
 * player opens ("Watch on YouTube", a profile) opens in the in-app browser
 * instead. Without a native WebView (a store build from before #6431), the
 * tap opens the link there too.
 */
function LinkPreviewVideo({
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
  const { tokens } = useFrappTheme();
  const styles = useMemo(() => createStyles(tokens), [tokens]);
  const [playing, setPlaying] = useState(false);
  const provider = videoEmbedProviderName(embed.provider);
  const box = [
    styles.videoBox,
    videoEmbedIsPortrait(embed.provider) ? styles.portrait : styles.landscape,
  ];

  if (playing) {
    const webView = loadWebView();
    if (webView) {
      const { WebView } = webView;
      return (
        // Claims the touch, so a tap on the player's controls never reaches
        // the row's own press and long-press.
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
            // Every request reaches `stayOnPlayer`: the library hands one
            // off the whitelist straight to the OS (`Linking.openURL`), any
            // scheme, before asking the app, so the whitelist is left open
            // and `stayOnPlayer` is the one gate.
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
      <View style={styles.playButton}>
        <PlayGlyph color="#FFFFFF" size={24} />
      </View>
    </Pressable>
  );
}

/**
 * Whether the player's WebView may load a request (#6430: it shows only the
 * player).
 *
 * - At the top, only the video's own player page (`videoEmbedIsPlayerPage`).
 *   Any other `https` page the player opens (a profile, "Watch on YouTube",
 *   the provider's sign-in) goes to the in-app browser; anything else (an
 *   app's own scheme, `intent:`, `tel:`) is dropped.
 * - Inside the player's own frames (iOS asks about those too), `https` only:
 *   the player's page decides what it embeds, as it does in a browser.
 */
export function stayOnPlayer(
  request: WebViewNavigation,
  embed: VideoEmbed,
): boolean {
  let target: URL;
  try {
    target = new URL(request.url);
  } catch {
    return false;
  }
  if (request.isTopFrame === false) {
    return target.protocol === "https:" || target.href === "about:blank";
  }
  if (target.href === "about:blank") return true;
  if (videoEmbedIsPlayerPage(embed, target.href)) return true;
  if (target.protocol === "https:") void openMessageLink(target.href);
  return false;
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    block: {
      alignSelf: "stretch",
      marginTop: tokens.spacing.xs,
      backgroundColor: tokens.color.surface.popover,
      borderRadius: tokens.radius.chip,
      borderLeftWidth: 2,
      borderLeftColor: tokens.color.border.control,
      paddingHorizontal: tokens.spacing.md,
      paddingVertical: tokens.spacing.sm,
      gap: tokens.spacing.xs,
    },
    pressed: { opacity: 0.7 },
    site: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    title: {
      ...typeRole({
        ...tokens.typography.role.label,
        weight: tokens.typography.weight.semibold,
      }),
      color: tokens.color.text.foreground,
    },
    description: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    textBlock: { gap: tokens.spacing.xs },
    videoBox: {
      marginTop: tokens.spacing.xs,
      borderRadius: tokens.radius.chip,
      overflow: "hidden",
      backgroundColor: tokens.color.surface.card,
      alignItems: "center",
      justifyContent: "center",
    },
    landscape: { width: "100%", aspectRatio: 16 / 9 },
    // A reel or a TikTok is tall: narrower than the row, so a whole one fits
    // on an iPhone screen with the message above it.
    portrait: { width: "70%", maxWidth: 280, aspectRatio: 9 / 16 },
    // Photo-overlay ink, fixed in both themes: it sits on the picture, as the
    // attachment grid's "+N" does.
    playButton: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(0,0,0,0.55)",
    },
    imageBox: {
      marginTop: tokens.spacing.xs,
      width: "100%",
      aspectRatio: 1.91,
      borderRadius: tokens.radius.chip,
      overflow: "hidden",
      backgroundColor: tokens.color.surface.card,
    },
  });
}
