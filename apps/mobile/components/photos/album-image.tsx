import { useState } from "react";
import {
  StyleSheet,
  View,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Image } from "expo-image";
import type { AlbumPhotoImage } from "@repo/hooks";
import type { SignetTokens } from "@repo/theme/signet";
import { isDecodableThumbhash } from "@repo/validation";
import { PhotosGlyph } from "@/components/more/more-glyphs";
import { useFrappTheme } from "@/lib/theme";

/**
 * The fade of a photo over its blur, chat's (`message-attachments.tsx`):
 * long enough to read as the blur sharpening, short enough that a photo from
 * the disk cache simply appears.
 */
const PHOTO_FADE_MS = 150;

/**
 * One album photo or cover, cropped to the box it is given (#6263): its
 * ThumbHash blur until it loads, then the smaller copy (`preview_url`), and
 * the original when there is no copy or the copy fails, as chat draws its
 * photos (`components/chat/message-attachments.tsx` `PhotoImage`).
 *
 * The URLs are signed and re-minted on every read, so the disk cache is keyed
 * by `cacheKey` (the photo's id), and a re-read draws from disk rather than
 * downloading the same photo again.
 *
 * `image` null draws the empty album's tile: the Photos glyph on the card
 * step, so an album with nothing in it still holds its square.
 */
export function AlbumImage({
  image,
  cacheKey,
  style,
  contentFit = "cover",
  full = false,
}: {
  image: AlbumPhotoImage | null;
  cacheKey: string;
  style: StyleProp<ViewStyle>;
  contentFit?: "cover" | "contain";
  /** The original, for the viewer; the smaller copy is its placeholder. */
  full?: boolean;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const [failedPreview, setFailedPreview] = useState(false);
  if (!image) {
    return (
      <View style={[style, styles.empty]}>
        <PhotosGlyph color={tokens.color.text.muted} size={24} />
      </View>
    );
  }
  const blur = isDecodableThumbhash(image.thumbhash)
    ? { thumbhash: image.thumbhash }
    : null;
  const preview =
    image.preview_url && !failedPreview
      ? { uri: image.preview_url, cacheKey: `album-photo:${cacheKey}:preview` }
      : null;
  const original = { uri: image.url, cacheKey: `album-photo:${cacheKey}` };
  const source = full ? original : (preview ?? original);
  const placeholder = full ? (preview ?? blur) : blur;
  return (
    <Image
      source={source}
      placeholder={placeholder}
      placeholderContentFit={contentFit === "cover" ? "cover" : "contain"}
      contentFit={contentFit}
      transition={PHOTO_FADE_MS}
      cachePolicy="disk"
      recyclingKey={cacheKey}
      accessibilityIgnoresInvertColors
      onError={() => {
        if (!full && preview) setFailedPreview(true);
      }}
      style={[styles.ground, style] as StyleProp<ImageStyle>}
    />
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    // The card step under a photo, so a slow one reads as a box, not a hole.
    ground: { backgroundColor: tokens.color.surface.surface1 },
    empty: {
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: tokens.color.surface.surface1,
    },
  });
}
