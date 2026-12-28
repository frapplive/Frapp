import {
  gifColumns,
  type GifShape,
  gifTileHeight,
} from "@repo/chat-core/gif-layout";
import { size, space } from "@repo/theme/tokens";

/** One of the GIFs there are to pick from. */
export type GifChoice = {
  id: string;
  title: string;
  preview: GifShape["preview"] & { url: string };
};

export type GifGridProps<Gif extends GifChoice> = {
  gifs: readonly Gif[];
  /** They answer the search before: still there, and dimmed. */
  waiting?: boolean;
  /** Play on sight, or hold the first frame. */
  autoplay: boolean;
  isStarred: (id: string) => boolean;
  onStar: (gif: Gif) => void;
  onPick: (gif: Gif) => void;
};

/** A tile is between a row and one and a half photos tall. */
const BOUNDS = { min: size.row, max: size.photo * 1.5, gap: space[2] };

/** How wide a tile is, two to `across`. */
export const gifTileWidth = (across: number) => (across - BOUNDS.gap) / 2;
export const gifTileTall = (gif: GifShape, width: number) =>
  gifTileHeight(gif, width, BOUNDS);
export const gifTwoColumns = <Gif extends GifShape>(
  gifs: readonly Gif[],
  width: number,
) => gifColumns(gifs, width, BOUNDS);

/** What holds the grid's place: each column's tiles, tall and short in turn. */
export const GIF_PLACES = [
  ["tall", "short", "tall"],
  ["short", "tall", "short"],
] as const;
