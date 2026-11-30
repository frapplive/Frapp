"use client";

import type { ReactNode } from "react";
import { blurStyle, usePhotoSource } from "@/lib/photo-image";
import { cn } from "@/lib/utils";

/** What a square tile draws: a stored photo's URLs and its ThumbHash. */
export interface TilePhoto {
  url: string;
  preview_url: string | null;
  thumbhash: string | null;
}

/**
 * One photo cropped to a square, as Google Photos' and iOS Photos' grids draw
 * them: the preview copy first and the original when it fails, over its
 * ThumbHash blur until it paints. A photo with no blur sits on the neutral
 * surface step, so the square is there before a byte arrives.
 *
 * A plain `<img>`, not next/image, for chat's reason: the URL is a signed
 * Storage link whose query string is the signature, which the Next image
 * loader would strip.
 */
export function PhotoSquare({
  photo,
  className,
  children,
}: {
  photo: TilePhoto;
  className?: string;
  /** Drawn over the photo (a selection mark). */
  children?: ReactNode;
}) {
  const { src, placeholder, onLoad, onError } = usePhotoSource({
    previewUrl: photo.preview_url,
    url: photo.url,
    thumbhash: photo.thumbhash,
  });
  return (
    <span
      className={cn(
        "relative block aspect-square w-full overflow-hidden rounded-md bg-surface-1",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        loading="lazy"
        draggable={false}
        onLoad={onLoad}
        onError={onError}
        className="absolute inset-0 h-full w-full object-cover"
        style={blurStyle(placeholder)}
      />
      {children}
    </span>
  );
}
