import {
  PageSkeleton,
  SectionSkeleton,
} from "@/components/shared/page-skeletons";
import { Skeleton } from "@/components/shared/async-states";
import { cn } from "@/lib/utils";

/**
 * The album grid's columns: as many covers of at least 9rem as the page
 * holds, so the 375px floor keeps two and a wide page beside a closed chat
 * five or six, as Google Photos' Albums grid reflows.
 */
export const ALBUM_GRID_CLASS =
  "grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-4 gap-y-5";

/**
 * An album's photos: smaller squares, tighter, as a camera roll draws them.
 * The gap is the spacing scale's `xs` (4px); the phone's album grid uses the
 * same, so the two apps draw one grid.
 */
export const PHOTO_GRID_CLASS =
  "grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-1";

/**
 * A photo square's corners in an album's grid: `--radius-xs` (8px, the
 * theme's `radius.chip`), a step under the album covers' `rounded-md`
 * (12px, `radius.control`) because the squares are smaller. Both apps use
 * these two: photo squares on `radius.chip`, the album list's covers on
 * `radius.control` (and the album page's big cover on `radius.card`,
 * `ALBUM_COVER_CLASS`).
 */
export const PHOTO_TILE_RADIUS = "rounded-xs";

/** The album's cover over its grid: the grid's full width, 3:2. */
export const ALBUM_COVER_CLASS = "aspect-[3/2] rounded-lg";

/**
 * The album panel's body starts the panel's 20px inset under its header
 * rule rather than `PanelBody`'s default `pt-1`, so the cover, the count or
 * Add photos' source switch don't sit against the line.
 */
export const PANEL_BODY_TOP_CLASS = "pt-5";

/** The title and count line widths the covers cycle, so tiles read as names. */
const TITLE_WIDTHS = ["w-[70%]", "w-[52%]", "w-[61%]", "w-[45%]"];

/** Album covers while they load: a square, then the title, then the count. */
export function AlbumTilesSkeleton({ count = 8 }: { count?: number }) {
  return (
    <ul aria-hidden="true" className={ALBUM_GRID_CLASS}>
      {Array.from({ length: count }, (_, index) => (
        <li key={index} className="space-y-2">
          <Skeleton className="aspect-square w-full rounded-md" />
          <Skeleton
            className={cn(
              "h-[13px]",
              TITLE_WIDTHS[index % TITLE_WIDTHS.length],
            )}
          />
          <Skeleton className="h-[11px] w-14" />
        </li>
      ))}
    </ul>
  );
}

/** An album's photo squares while they load. */
export function PhotoSquaresSkeleton({ count = 12 }: { count?: number }) {
  return (
    <ul aria-hidden="true" className={PHOTO_GRID_CLASS}>
      {Array.from({ length: count }, (_, index) => (
        <li key={index}>
          <Skeleton className={cn("aspect-square w-full", PHOTO_TILE_RADIUS)} />
        </li>
      ))}
    </ul>
  );
}

/** `/photos` while it loads: the grid of covers under the live header. */
export function PhotosPageSkeleton() {
  return (
    <PageSkeleton label="Loading albums">
      <AlbumTilesSkeleton />
    </PageSkeleton>
  );
}

/** The grid while the albums load, under the page's live header. */
export function AlbumsSectionSkeleton() {
  return (
    <SectionSkeleton label="Loading albums">
      <AlbumTilesSkeleton />
    </SectionSkeleton>
  );
}

/** An album's body while its read is in flight. */
export function AlbumBodySkeleton() {
  return (
    <SectionSkeleton label="Loading album" className="space-y-4">
      <Skeleton className="h-[11px] w-16" />
      <PhotoSquaresSkeleton />
    </SectionSkeleton>
  );
}
