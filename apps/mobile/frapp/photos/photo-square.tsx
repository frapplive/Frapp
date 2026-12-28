import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { AlbumPhotoImage, CoverFocus } from "@repo/hooks";
import { coverPosition } from "@repo/hooks/album-look";
import { PhotoImage } from "@repo/ui/phone/photo-image";
import { color, radius } from "@repo/theme/phone";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * The disk-cache key of an album photo's smaller copy and its original. The
 * URLs are signed and minted again on every read, so the cache is keyed by
 * the photo's id: a reread draws from disk rather than downloading the same
 * photo again, and a changed cover is a new key, not the old file.
 */
function albumPhotoCacheKey(
  photoId: string,
  copy: "preview" | "original",
): string {
  return copy === "preview"
    ? `album-photo:${photoId}:preview`
    : `album-photo:${photoId}`;
}

/** An album photo's original and its smaller copy, as `PhotoImage` takes them. */
export function albumPhotoSources(image: AlbumPhotoImage, cacheId: string) {
  return {
    original: {
      uri: image.url,
      cacheKey: albumPhotoCacheKey(cacheId, "original"),
    },
    preview: image.preview_url
      ? {
          uri: image.preview_url,
          cacheKey: albumPhotoCacheKey(cacheId, "preview"),
        }
      : null,
  };
}

/**
 * One album photo filling what it is in, cropped to it: its ThumbHash blur
 * until it loads, then the smaller copy, and the original when there is no
 * copy or the copy fails. `full` draws the original over the smaller copy,
 * for a photo as wide as the screen. `focus` is a cover's.
 */
export function AlbumImage({
  image,
  cacheId,
  focus,
  full = false,
  onNaturalSize,
}: {
  image: AlbumPhotoImage;
  /** The photo's id, for its cache key. */
  cacheId: string;
  focus?: CoverFocus | null;
  full?: boolean;
  onNaturalSize?: (width: number, height: number) => void;
}) {
  const { original, preview } = albumPhotoSources(image, cacheId);
  const first = full ? original : (preview ?? original);
  return (
    <PhotoImage
      source={first}
      fallback={full ? (preview ?? undefined) : preview ? original : undefined}
      placeholderSource={full ? preview : undefined}
      thumbhash={image.thumbhash}
      recyclingKey={cacheId}
      contentFit="cover"
      contentPosition={focus ? coverPosition(focus) : undefined}
      onNaturalSize={onNaturalSize}
      style={StyleSheet.absoluteFill}
    />
  );
}

/**
 * One album photo cropped to a square (P3HPhoneAlbum). `image` null is an
 * album with nothing in it yet: the photo symbol on the held grey, so it
 * still holds its square. `children` draws over it (a pick's mark).
 */
export function PhotoSquare({
  image,
  cacheId,
  style,
  children,
}: {
  image: AlbumPhotoImage | null;
  /** The photo's id, for its cache key; a pick's own key for a local file. */
  cacheId: string;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  if (!image) {
    return (
      <View style={[styles.square, styles.empty, style]}>
        <Symbol name="photo" tint={color.textFaint} />
        {children}
      </View>
    );
  }
  return (
    <View style={[styles.square, style]}>
      <AlbumImage image={image} cacheId={cacheId} />
      {children}
    </View>
  );
}

/** A local photo picked to upload, drawn by its file until it is sent. */
export function LocalSquare({
  uri,
  children,
}: {
  uri: string;
  children?: ReactNode;
}) {
  return (
    <View style={styles.square}>
      <PhotoImage
        source={{ uri }}
        recyclingKey={uri}
        contentFit="cover"
        style={StyleSheet.absoluteFill}
      />
      {children}
    </View>
  );
}

/** `items` in rows of `columns`, the last one short. */
export function gridRows<T>(items: readonly T[], columns: number): T[][] {
  const rows: T[][] = [];
  for (let at = 0; at < items.length; at += columns) {
    rows.push(items.slice(at, at + columns));
  }
  return rows;
}

const styles = StyleSheet.create({
  square: {
    width: "100%",
    aspectRatio: 1,
    overflow: "hidden",
    borderRadius: radius.group,
    backgroundColor: color.fillActive,
  },
  empty: { alignItems: "center", justifyContent: "center" },
});
