"use client";

import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { FOCUS_RING } from "@/components/ui/focus";
import { blurStyle, usePhotoSource } from "@/lib/photo-image";
import { cn } from "@/lib/utils";
import { PHOTO_TILE_RADIUS } from "./photos-skeleton";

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

/**
 * The dashed square in a photo grid's first slot that adds to it: an empty
 * album's Add photos, and Add photos' Upload.
 */
export function AddPhotoSquare({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex aspect-square w-full flex-col items-center justify-center gap-1.5 border border-dashed border-control-edge text-sm font-semibold text-muted-foreground transition-colors hover:bg-card-hover hover:text-foreground",
        PHOTO_TILE_RADIUS,
        FOCUS_RING,
      )}
    >
      <Plus className="h-5 w-5" aria-hidden="true" />
      {label}
    </button>
  );
}
