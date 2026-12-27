/**
 * What web's GIF picker (`apps/web/frapp/chat/gif-picker.tsx`) and the
 * phone's sheet (`apps/mobile/frapp/chat/gif-picker.tsx`) draw alike, kept
 * once so the two stay in step (#4631, #6995): the two columns at the GIFs'
 * own heights. Each app passes its own tile width and
 * token sizes.
 */

/** The part of a GIF result the layout reads: its preview's shape. */
export interface GifShape {
  preview: { width: number; height: number };
}

export interface GifTileBounds {
  /** The shortest a tile is drawn: a row's height. */
  min: number;
  /** The tallest: one and a half photos'. */
  max: number;
}

/** A tile's height at its own shape, held between `min` and `max`. */
export function gifTileHeight(
  gif: GifShape,
  tileWidth: number,
  { min, max }: GifTileBounds,
): number {
  const { width, height } = gif.preview;
  const natural = (tileWidth * height) / Math.max(width, 1);
  return Math.round(Math.min(Math.max(natural, min), max));
}

/** Each GIF goes in the shorter column, so the two stay level. */
export function gifColumns<T extends GifShape>(
  results: readonly T[],
  tileWidth: number,
  bounds: GifTileBounds & { gap: number },
): T[][] {
  const columns: T[][] = [[], []];
  const heights = [0, 0];
  for (const gif of results) {
    const column = heights[0]! <= heights[1]! ? 0 : 1;
    columns[column]!.push(gif);
    heights[column]! += gifTileHeight(gif, tileWidth, bounds) + bounds.gap;
  }
  return columns;
}
