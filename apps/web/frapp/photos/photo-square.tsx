"use client";

import type { CSSProperties, ReactNode, Ref } from "react";
import type { CoverFocus } from "@repo/hooks";
import { coverPosition } from "@repo/hooks/album-look";
import { blurStyle, smallCopyStyle, usePhotoSource } from "@/lib/photo-image";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { Symbol } from "@repo/ui/web/symbol";

/** What is drawn of a stored photo: its URLs and its ThumbHash. */
export interface PhotoImage {
  url: string;
  preview_url?: string | null;
  thumbhash?: string | null;
}

/** An album on Photos and a grid's photos share one corner. */
export const PHOTO_CORNER_CLASS = "fr:rounded-group";

/**
 * One photo cropped to a square, as Google Photos' and iOS Photos' grids draw
 * them.
 */
export function PhotoSquare({
  photo,
  className,
  children,
}: {
  photo: PhotoImage;
  className?: string;
  /** Drawn over the photo: a pick's mark. */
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
      <AlbumImage photo={photo} />
      {children}
    </span>
  );
}

/** Where a photo that fills a frame of another shape is held in it. */
export function heldAt(focus: CoverFocus | null | undefined): CSSProperties {
  const { left, top } = coverPosition(focus);
  const position = `${left} ${top}`;
  return { objectPosition: position, backgroundPosition: position };
}

/**
 * A photo filling what it is in: its smaller copy first and the original when
 * that fails, over its ThumbHash blur until it paints. `full` is the original,
 * over the smaller copy until it paints, for a cover across the pane. `focus`
 * is the point of it to hold in view, the middle when nobody has said.
 *
 * A plain `<img>`, not next/image: the URL is a signed Storage link whose
 * query string is the signature, which Next's image loader would drop.
 */
export function AlbumImage({
  ref,
  photo,
  focus,
  full = false,
  onNaturalSize,
}: {
  ref?: Ref<HTMLImageElement>;
  photo: PhotoImage;
  focus?: CoverFocus | null;
  full?: boolean;
  /** Told the photo's own size once it has loaded. */
  onNaturalSize?: (width: number, height: number) => void;
}) {
  const small = photo.preview_url ?? null;
  const { src, placeholder, loaded, onLoad, onError } = usePhotoSource({
    previewUrl: full ? null : small,
    url: photo.url,
    thumbhash: photo.thumbhash ?? null,
  });
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a signed storage URL that expires within the hour; Next's optimiser would cache it past that and drop its signature.
    <img
      src={src}
      alt=""
      ref={ref}
      loading={full ? "eager" : "lazy"}
      draggable={false}
      onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
        onLoad();
        onNaturalSize?.(naturalWidth, naturalHeight);
      }}
      onError={onError}
      className="fr:absolute fr:inset-0 fr:size-full fr:object-cover"
      style={{
        ...(full && small && !loaded
          ? smallCopyStyle(small)
          : blurStyle(placeholder)),
        ...heldAt(focus),
      }}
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
      <Symbol name="plus" size="regular" />
      {label}
    </button>
  );
}

/** Photos to pick from, close together. */
export const PHOTO_GRID_CLASS =
  "fr:m-0 fr:grid fr:list-none fr:grid-cols-6 fr:gap-1.5 fr:p-0";
