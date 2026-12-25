import { formatDaySpan } from "@repo/formatting";
import type { CoverFocus, PhotoAlbum } from "./use-photo-albums";

/**
 * How an album looks, the same on web and the phone (`spec/behavior/photos.md`
 * § Screens): which of its photos is drawn large, when it happened, and where
 * a cover is held when it is cropped. Pure, so each app only draws it.
 */

/** An album's grid: photos to a line, and plain lines between the large ones. */
export interface AlbumGrid {
  columns: number;
  linesBetween: number;
}

export const ALBUM_GRIDS = {
  web: { columns: 6, linesBetween: 1 },
  phone: { columns: 3, linesBetween: 2 },
} as const satisfies Record<string, AlbumGrid>;

/**
 * A run of photos drawn together: one line of them, or two lines with one
 * photo across both, two columns wide, at the block's left or right.
 */
export interface AlbumBlock {
  /** The first photo's place in the album, and the place after its last. */
  start: number;
  end: number;
  large: "left" | "right" | null;
}

/**
 * An album's photos in blocks, so it reads as a spread and not a contact
 * sheet: a block with a large photo, the grid's plain lines, then a large one
 * on the other side, and on. What is left at the end and can't fill a block
 * with a large photo is drawn as plain lines.
 */
export function albumBlocks(count: number, grid: AlbumGrid): AlbumBlock[] {
  const { columns, linesBetween } = grid;
  const withLarge = 1 + 2 * (columns - 2);
  const blocks: AlbumBlock[] = [];
  let side: "left" | "right" = "left";
  let start = 0;
  while (start < count) {
    if (count - start >= withLarge) {
      blocks.push({ start, end: start + withLarge, large: side });
      start += withLarge;
      side = side === "left" ? "right" : "left";
    }
    // A short tail is never a large block, so every line left is drawn here.
    const lines = count - start < withLarge ? Infinity : linesBetween;
    for (let line = 0; line < lines && start < count; line += 1) {
      const end = Math.min(start + columns, count);
      blocks.push({ start, end, large: null });
      start = end;
    }
  }
  return blocks;
}

/**
 * The place of a block's large photo, `null` in a plain line: its first at
 * the left, and at the right the one that ends its first line, so the photos
 * keep their order read line by line.
 */
export function largePhotoAt(
  block: AlbumBlock,
  grid: AlbumGrid,
): number | null {
  if (block.large === null) return null;
  return block.large === "left"
    ? block.start
    : block.start + (grid.columns - 2);
}

/** "October 10 to 12": an album's first photo to its last. */
export function albumWhen(
  album: Pick<PhotoAlbum, "first_posted_at" | "last_posted_at">,
  now?: Date,
): string | null {
  return formatDaySpan(album.first_posted_at, album.last_posted_at, now);
}

/** The faces of who added the photos: up to `most`, and how many more. */
export function albumFaces(
  { user_ids, count }: PhotoAlbum["contributors"],
  most: number,
): { ids: string[]; more: number } {
  const ids = user_ids.slice(0, most);
  return { ids, more: Math.max(0, count - ids.length) };
}

/** The middle: where a cover nobody has moved is held. */
export const COVER_MIDDLE: CoverFocus = { x: 50, y: 50 };

/** The cover's focus as CSS `object-position` and `contentPosition` take it. */
export function coverPosition(focus: CoverFocus | null | undefined): {
  left: `${number}%`;
  top: `${number}%`;
} {
  const { x, y } = focus ?? COVER_MIDDLE;
  return { left: `${x}%`, top: `${y}%` };
}

type Box = { width: number; height: number };

/** How far a photo that fills `frame` runs past it, each way. */
function overflow(photo: Box, frame: Box): Box {
  if (!photo.width || !photo.height) return { width: 0, height: 0 };
  const scale = Math.max(
    frame.width / photo.width,
    frame.height / photo.height,
  );
  return {
    width: photo.width * scale - frame.width,
    height: photo.height * scale - frame.height,
  };
}

/** Which way a photo can be dragged in a frame it fills. */
export function coverDragAxis(photo: Box, frame: Box): "x" | "y" | null {
  const over = overflow(photo, frame);
  if (Math.max(over.width, over.height) < 1) return null;
  return over.width > over.height ? "x" : "y";
}

/**
 * Where a cover is held once it is dragged by `moved` from `from`, in the
 * same points as `frame`: it follows the finger and stops at its own edges.
 */
export function coverFocusAfterDrag({
  from,
  moved,
  photo,
  frame,
}: {
  from: CoverFocus;
  moved: { x: number; y: number };
  photo: Box;
  frame: Box;
}): CoverFocus {
  const over = overflow(photo, frame);
  const along = (at: number, by: number, room: number) =>
    room < 1 ? at : Math.min(100, Math.max(0, at - (by / room) * 100));
  return {
    x: along(from.x, moved.x, over.width),
    y: along(from.y, moved.y, over.height),
  };
}
