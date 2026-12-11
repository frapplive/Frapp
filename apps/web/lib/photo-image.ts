"use client";

import { useState, type CSSProperties } from "react";
import { thumbhashPlaceholderUrl } from "@/lib/chat/photo-preview";

/**
 * How web draws a stored photo before and while it loads, shared by chat's
 * attachments (`components/chat/message-attachments.tsx`) and Photos' albums
 * in both trees (`components/photos/`, `frapp/photos/photo-square.tsx`): the stored size when it gives the shape, the
 * ThumbHash blur behind the image until it paints, and the smaller preview
 * copy first, falling back to the original when the copy fails.
 */

/** A photo's stored size, when it gives the shape; a lone edge doesn't. */
export function storedSize(
  width: number | null | undefined,
  height: number | null | undefined,
): { width: number; height: number } | null {
  return width != null && height != null && width > 0 && height > 0
    ? { width, height }
    : null;
}

/** The ThumbHash blur behind a photo until it paints. */
export function blurStyle(placeholder: string | null): CSSProperties {
  return placeholder
    ? { backgroundImage: `url("${placeholder}")`, backgroundSize: "100% 100%" }
    : {};
}

/**
 * Which URL a photo draws and its blur: the preview copy when there is one,
 * the original when there is not or the preview fails to load, and the
 * ThumbHash placeholder until the image paints. Spread `onLoad` and `onError`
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
  src: string;
  placeholder: string | null;
  onLoad: () => void;
  onError: () => void;
} {
  const [previewFailed, setPreviewFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const src = !previewFailed && previewUrl ? previewUrl : url;
  return {
    src,
    placeholder: loaded ? null : thumbhashPlaceholderUrl(thumbhash),
    onLoad: () => setLoaded(true),
    onError: () => {
      if (src !== url) setPreviewFailed(true);
    },
  };
}
