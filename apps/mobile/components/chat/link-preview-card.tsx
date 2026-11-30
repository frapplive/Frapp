import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { linkPreviewSiteLabel } from "@repo/chat-core/links";
import type { LinkPreview } from "@repo/chat-core/types";
import { useLinkPreviewImage } from "@repo/hooks";
import { SignetTokens } from "@repo/theme/signet";
import { openMessageLink } from "@/lib/chat/open-link";
import { typeRole, useFrappTheme } from "@/lib/theme";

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

  return (
    <Pressable
      testID="link-preview-card"
      accessibilityRole="link"
      accessibilityLabel={`${preview.title}, ${site}`}
      onPress={() =>
        void openMessageLink(preview.url, { dashboardLinksInApp: true })
      }
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.block, pressed ? styles.pressed : null]}
    >
      <Text style={styles.site} numberOfLines={1}>
        {site}
      </Text>
      <Text style={styles.title} numberOfLines={2}>
        {preview.title}
      </Text>
      {preview.description ? (
        <Text style={styles.description} numberOfLines={2}>
          {preview.description}
        </Text>
      ) : null}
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
