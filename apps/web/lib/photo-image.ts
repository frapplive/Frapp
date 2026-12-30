"use client";

import { useState, type CSSProperties } from "react";
import { thumbhashPlaceholderUrl } from "@/lib/chat/photo-preview";

/**
 * How web draws an album's photos before and while they load
 * (`frapp/photos/album-image.tsx`): the stored size when it gives the shape,
 * the ThumbHash blur behind the image until it paints, and the smaller preview
 * copy first, falling back to the original when the copy fails.
 */

/** The ThumbHash blur behind a photo until it paints. */
export function blurStyle(placeholder: string | null): CSSProperties {
  return placeholder
    ? { backgroundImage: `url("${placeholder}")`, backgroundSize: "100% 100%" }
    : {};
}

/** The smaller copy behind a photo drawn at full size, until it paints. */
export function smallCopyStyle(url: string): CSSProperties {
  return { backgroundImage: `url("${url}")`, backgroundSize: "cover" };
}

/**
 * Which URL a photo draws and its blur: the preview copy when there is one,
 * the original when there is not or the preview fails to load, and the
 * ThumbHash placeholder until the image paints. `src` is null when neither
 * loads: the links in a list held for over an hour have expired, and the list
 * read again brings new ones, which are tried afresh. Spread `onLoad` and `onError`
 * onto the `<img>`.
 */
export function usePhotoSource({
  previewUrl,
  url,
  thumbhash,
}: {
  previewUrl: string | null | undefined;
  url: string;
  thumbhash: string | null | undefined;
}): {
  src: string | null;
  placeholder: string | null;
  loaded: boolean;
  onLoad: () => void;
  onError: () => void;
} {
  const [failed, setFailed] = useState<readonly string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const src =
    [previewUrl, url].find((link) => link && !failed.includes(link)) ?? null;
  return {
    src,
    placeholder: loaded && src ? null : thumbhashPlaceholderUrl(thumbhash),
    loaded,
    onLoad: () => setLoaded(true),
    onError: () => {
      if (src) setFailed((links) => [...links, src]);
    },
  };
}
