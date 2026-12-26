import { useState } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { Image, type ImageContentPosition, type ImageStyle } from "expo-image";
import { isDecodableThumbhash } from "@repo/validation";

/**
 * Where a photo is drawn from. `cacheKey` names the file, not the URL: a
 * signed URL changes on every fetch, so keyed by URL every scroll back and
 * every reopen downloaded the photo again (`lib/chat/photo-cache.ts`).
 */
export interface PhotoSource {
  uri: string;
  cacheKey?: string;
}

/**
 * The fade of a photo over its blur: long enough to read as the blur
 * sharpening, short enough that a photo from the disk cache simply appears.
 */
const PHOTO_FADE_MS = 150;

type PhotoStyle = StyleProp<ViewStyle> | StyleProp<ImageStyle>;

/**
 * One photo, as chat's messages and Photos' albums draw it: its blur until it
 * loads, then the photo, falling back to `fallback` (the original on the
 * server) when its first source fails.
 *
 * `expo-image` draws it, for its disk cache (each file is downloaded once,
 * under its `cacheKey`, however often its URL is re-signed) and because it
 * decodes the ThumbHash natively and fades the photo in over it.
 *
 * The placeholder is `placeholderSource` when given (the viewer's smaller
 * copy under the original), else the ThumbHash blur. A hash the decoder can't
 * read in full would crash it on iOS, so one is drawn only after
 * `isDecodableThumbhash` passes it, whatever the caller checked.
 */
export function PhotoImage({
  source,
  fallback,
  thumbhash,
  placeholderSource,
  recyclingKey,
  contentFit,
  contentPosition,
  placeholderContentFit = contentFit === "cover" ? "cover" : "fill",
  style,
  onNaturalSize,
  onFailed,
}: {
  source: PhotoSource;
  /** Tried when `source` fails: a local file the OS cleaned up, or a preview copy that did not upload. */
  fallback?: PhotoSource;
  /** The photo's ThumbHash, drawn as a blur until the photo has loaded. */
  thumbhash?: string | null;
  /** An image to hold the place instead of the blur. */
  placeholderSource?: PhotoSource | null;
  recyclingKey: string;
  contentFit: "contain" | "cover";
  /** The part of a cropped photo to hold in view; its middle when left out. */
  contentPosition?: ImageContentPosition;
  placeholderContentFit?: "contain" | "cover" | "fill";
  style: PhotoStyle;
  /** Told the image's own pixel size once it loads. */
  onNaturalSize?: (width: number, height: number) => void;
  /** Told when the photo can't be drawn: its source failed, and its fallback too. */
  onFailed?: () => void;
}) {
  // Which source failed, by URL: a signed URL re-minted by a refetch is a
  // new chance, so it is tried again rather than skipped for the fallback.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const failedFirst = failedUri === source.uri;
  const drawn = failedFirst && fallback ? fallback : source;
  const blur =
    thumbhash && isDecodableThumbhash(thumbhash) ? { thumbhash } : null;
  return (
    <Image
      source={drawn}
      placeholder={placeholderSource ?? blur}
      placeholderContentFit={placeholderContentFit}
      contentFit={contentFit}
      contentPosition={contentPosition}
      transition={PHOTO_FADE_MS}
      cachePolicy="disk"
      recyclingKey={recyclingKey}
      accessibilityIgnoresInvertColors
      onLoad={(event) => {
        const size = event?.source;
        if (onNaturalSize && size) onNaturalSize(size.width, size.height);
      }}
      onError={() => {
        if (fallback && !failedFirst) setFailedUri(source.uri);
        else onFailed?.();
      }}
      style={style as ImageStyle}
    />
  );
}
