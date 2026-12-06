/**
 * What web's GIF picker (`apps/web/frapp/chat/gif-picker.tsx`) and the
 * phone's sheet (`apps/mobile/frapp/chat/gif-picker.tsx`) draw alike, kept
 * once so the two stay in step (#4631, #6995): the GIF symbol, and the two
 * columns at the GIFs' own heights. Each app passes its own tile width and
 * token sizes.
 */

/**
 * The GIF symbol (R6Composer): the letters in a frame, as no picture says
 * "GIF". Path data on a 24-unit box, stroked, never filled, at its own
 * stroke width: the letters are spaced for it, and a heavier line closes
 * the F's bars into a block. Web draws it as inline SVG (`GifSymbol`), the
 * phone through `react-native-svg` (`frapp/ui/symbol.tsx`).
 */
export const GIF_GLYPH = {
  paths: [
    "M3.5 6h17v12h-17z",
    "M9.5 10.3H7.3v3.4h2.2v-1.4",
    "M12.3 10.3v3.4",
    "M17 10.3h-2.2v3.4",
    "M14.8 12.2h1.7",
  ],
  strokeWidth: 1.7,
} as const;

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
