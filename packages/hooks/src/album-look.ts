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
 * The side of an album's first large photo. The left is its first photo, so
 * when that one is the cover it starts at the right: the cover is already
 * across the top, and isn't drawn large twice. The album says so itself, so
 * the squares stand where the photos will before any is read.
 */
export function firstLargeSide(
  album: Pick<PhotoAlbum, "cover_first"> | undefined,
): "left" | "right" {
  return album?.cover_first ? "right" : "left";
}

/**
 * An album's photos in blocks, so it reads as a spread and not a contact
 * sheet: a block with a large photo, the grid's plain lines, then a large one
 * on the other side, and on. What is left at the end and can't fill a block
 * with a large photo is drawn as plain lines.
 */
export function albumBlocks(
  count: number,
  grid: AlbumGrid,
  firstSide: "left" | "right" = "left",
): AlbumBlock[] {
  const { columns, linesBetween } = grid;
  const withLarge = 1 + 2 * (columns - 2);
  const blocks: AlbumBlock[] = [];
  let side = firstSide;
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

/**
 * Where each block starts under the grid's top, then where one after the last
 * would: `cell` is a photo's side and `gap` what is between two.
 */
export function albumBlockTops(
  blocks: readonly AlbumBlock[],
  cell: number,
  gap: number,
): number[] {
  const tops = [0];
  for (const { large } of blocks) {
    const tall = large ? cell * 2 + gap : cell;
    tops.push(tops[tops.length - 1]! + tall + gap);
  }
  return tops;
}

/** Some of an album's blocks: the first of them, and the one after the last. */
export type AlbumBlocksDrawn = { from: number; to: number };

/**
 * The blocks to draw where the grid is scrolled to `y` in a window `tall`
 * high: what shows, and as much again above and below it, so a flick doesn't
 * outrun them.
 */
export function albumBlocksNear(
  tops: readonly number[],
  y: number,
  tall: number,
): AlbumBlocksDrawn {
  const last = tops.length - 1;
  let from = 0;
  while (from < last - 1 && tops[from + 1]! < y - tall) from += 1;
  let to = Math.min(last, from + 1);
  while (to < last && tops[to]! < y + tall * 2) to += 1;
  return { from, to };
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

/**
 * How far a photo that fills `frame` runs past it, each way: the room there
 * is to drag it in. Under a point is none.
 */
export function coverRoom(photo: Box, frame: Box): Box {
  if (!photo.width || !photo.height) return { width: 0, height: 0 };
  const scale = Math.max(
    frame.width / photo.width,
    frame.height / photo.height,
  );
  const past = (side: number, of: number) =>
    side * scale - of < 1 ? 0 : side * scale - of;
  return {
    width: past(photo.width, frame.width),
    height: past(photo.height, frame.height),
  };
}

/** Which way a cover can be dragged, or `null` for one that fits its frame. */
export function coverDragAxis(room: Box): "x" | "y" | null {
  if (room.width === 0 && room.height === 0) return null;
  return room.width > room.height ? "x" : "y";
}

/**
 * Where a cover is held once it is dragged by `moved` from `from`, in the
 * same points as its `room`: it follows the finger and stops at its edges.
 */
export function coverFocusAfterDrag({
  from,
  moved,
  room,
}: {
  from: CoverFocus;
  moved: { x: number; y: number };
  room: Box;
}): CoverFocus {
  const along = (at: number, by: number, most: number) =>
    most === 0 ? at : Math.min(100, Math.max(0, at - (by / most) * 100));
  return {
    x: along(from.x, moved.x, room.width),
    y: along(from.y, moved.y, room.height),
  };
}

/** A cover moved without dragging it: by a screen reader, or an arrow key. */
export function coverFocusAfterStep(
  from: CoverFocus,
  axis: "x" | "y",
  by: number,
): CoverFocus {
  return { ...from, [axis]: Math.min(100, Math.max(0, from[axis] + by)) };
}

/** The focus as the API keeps it: whole percents. */
export function wholeFocus({ x, y }: CoverFocus): CoverFocus {
  return { x: Math.round(x), y: Math.round(y) };
}
