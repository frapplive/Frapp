import { StyleSheet } from "react-native";
import type { AlbumPhotoImage, CoverFocus } from "@repo/hooks";
import { coverPosition } from "@repo/hooks/album-look";
import { PhotoImage } from "@repo/ui/phone/photo-image";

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

/** `items` in rows of `columns`, the last one short. */
export function gridRows<T>(items: readonly T[], columns: number): T[][] {
  const rows: T[][] = [];
  for (let at = 0; at < items.length; at += columns) {
    rows.push(items.slice(at, at + columns));
  }
  return rows;
}
