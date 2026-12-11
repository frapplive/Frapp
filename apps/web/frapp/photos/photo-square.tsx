"use client";

import { Image as ImageIcon, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { blurStyle, usePhotoSource } from "@/lib/photo-image";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";

/** What a square draws: a stored photo's URLs and its ThumbHash. */
export interface SquarePhoto {
  url: string;
  preview_url?: string | null;
  thumbhash?: string | null;
}

/** An album's cover and a grid's photos share one corner. */
export const PHOTO_CORNER_CLASS = "fr:rounded-group";

/**
 * One photo cropped to a square, as Google Photos' and iOS Photos' grids draw
 * them: the preview copy first and the original when it fails, over its
 * ThumbHash blur until it paints. With nothing to draw (an album with no
 * cover) it is the neutral step with the photo symbol, as the 3H sheet's
 * tiles are (P3HPhotos).
 *
 * A plain `<img>`, not next/image: the URL is a signed Storage link whose
 * query string is the signature, which Next's image loader would drop.
 */
export function PhotoSquare({
  photo,
  className,
  children,
}: {
  photo: SquarePhoto | null;
  className?: string;
  /** Drawn over the photo: a pick's mark, a cover's menu. */
  children?: ReactNode;
}) {
  return (
    <span
      className={cn(
        "fr:relative fr:block fr:aspect-square fr:w-full fr:overflow-hidden fr:bg-fill-active",
        PHOTO_CORNER_CLASS,
        className,
      )}
    >
      {photo ? (
        <SquareImage photo={photo} />
      ) : (
        <span className="fr:absolute fr:inset-0 fr:flex fr:items-center fr:justify-center fr:text-text-faint">
          <ImageIcon aria-hidden="true" className="fr:size-icon" />
        </span>
      )}
      {children}
    </span>
  );
}

function SquareImage({ photo }: { photo: SquarePhoto }) {
  const { src, placeholder, onLoad, onError } = usePhotoSource({
    previewUrl: photo.preview_url ?? null,
    url: photo.url,
    thumbhash: photo.thumbhash ?? null,
  });
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL that expires within the hour; Next's optimiser would cache it past that and drop its signature.
    <img
      src={src}
      alt=""
      loading="lazy"
      draggable={false}
      onLoad={onLoad}
      onError={onError}
      className="fr:absolute fr:inset-0 fr:size-full fr:object-cover"
      style={blurStyle(placeholder)}
    />
  );
}

/** The dashed square in Upload's first slot, which opens the file picker. */
export function AddPhotoSquare({
  label,
  onClick,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "fr:flex fr:aspect-square fr:w-full fr:cursor-pointer fr:flex-col fr:items-center fr:justify-center fr:gap-1.5 fr:border fr:border-dashed fr:border-control-edge fr:bg-transparent fr:text-label fr:font-semibold fr:text-text-muted fr:hover:bg-fill-hover fr:hover:text-text fr:disabled:cursor-default",
        PHOTO_CORNER_CLASS,
        FOCUS_CLASS,
      )}
    >
      <Plus aria-hidden="true" className="fr:size-icon" />
      {label}
    </button>
  );
}

/** Albums, four to a line at the pane's full width (P3HPhotos). */
export const ALBUM_GRID_CLASS =
  "fr:m-0 fr:grid fr:list-none fr:grid-cols-4 fr:gap-4 fr:p-0";

/** An album's photos, close together (P3HAlbum). */
export const PHOTO_GRID_CLASS =
  "fr:m-0 fr:grid fr:list-none fr:grid-cols-6 fr:gap-1.5 fr:p-0";
