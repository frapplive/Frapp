import { useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { AlbumPhotoImage } from "@repo/hooks";
import type { SignetTokens } from "@repo/theme/signet";
import { PhotosGlyph } from "@/components/more/more-glyphs";
import { PhotoImage } from "@/components/photo-image";
import { PhotoPagerStatus } from "@/components/photo-pager";
import { useFrappTheme } from "@/lib/theme";

/**
 * One album photo or cover, cropped to the box it is given (#6263): its
 * ThumbHash blur until it loads, then the smaller copy (`preview_url`), and
 * the original when there is no copy or the copy fails, drawn by the
 * `PhotoImage` chat's photos draw with (`components/photo-image.tsx`).
 *
 * The URLs are signed and re-minted on every read, so the disk cache is keyed
 * by `cacheKey` (the photo's id), and a re-read draws from disk rather than
 * downloading the same photo again.
 *
 * `full`, in the pager, the original falls back to the smaller copy, and a
 * photo with neither says so in the pager's words (`PhotoPagerStatus`)
 * rather than leaving the page black. That is remembered by URL, so the
 * fresh signed URL a refetch hands back is tried again.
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
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!image) {
    return (
      <View style={[style, styles.empty]}>
        <PhotosGlyph color={tokens.color.text.muted} size={24} />
      </View>
    );
  }
  const preview = image.preview_url
    ? { uri: image.preview_url, cacheKey: `album-photo:${cacheKey}:preview` }
    : null;
  const original = { uri: image.url, cacheKey: `album-photo:${cacheKey}` };
  if (full && failedUrl === image.url) {
    return <PhotoPagerStatus failed style={style} />;
  }
  // The viewer draws the original over the smaller copy the grid already
  // holds; a grid draws the copy, falling back to the original.
  return (
    <PhotoImage
      source={full ? original : (preview ?? original)}
      fallback={(full ? preview : preview && original) ?? undefined}
      thumbhash={image.thumbhash}
      placeholderSource={full ? preview : null}
      placeholderContentFit={contentFit}
      contentFit={contentFit}
      recyclingKey={cacheKey}
      onFailed={full ? () => setFailedUrl(image.url) : undefined}
      style={[styles.ground, style]}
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
