import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { AlbumPhotoImage } from "@repo/hooks";
import { PhotoImage } from "@/lib/photo-image";
import { color, radius } from "@repo/theme/phone";
import { Symbol } from "../ui/symbol";

/**
 * The disk-cache key of an album photo's smaller copy and its original. The
 * URLs are signed and minted again on every read, so the cache is keyed by
 * the photo's id: a reread draws from disk rather than downloading the same
 * photo again, and a changed cover is a new key, not the old file.
 */
export function albumPhotoCacheKey(
  photoId: string,
  copy: "preview" | "original",
): string {
  return copy === "preview"
    ? `album-photo:${photoId}:preview`
    : `album-photo:${photoId}`;
}

/**
 * One album photo or cover cropped to a square (P3HPhonePhotos,
 * P3HPhoneAlbum): its ThumbHash blur until it loads, then the smaller copy,
 * and the original when there is no copy or the copy fails. `image` null is
 * an album with nothing in it yet: the photo symbol on the held grey, so it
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
  const original = {
    uri: image.url,
    cacheKey: albumPhotoCacheKey(cacheId, "original"),
  };
  const preview = image.preview_url
    ? {
        uri: image.preview_url,
        cacheKey: albumPhotoCacheKey(cacheId, "preview"),
      }
    : null;
  return (
    <View style={[styles.square, style]}>
      <PhotoImage
        source={preview ?? original}
        fallback={preview ? original : undefined}
        thumbhash={image.thumbhash}
        recyclingKey={cacheId}
        contentFit="cover"
        style={StyleSheet.absoluteFill}
      />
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
