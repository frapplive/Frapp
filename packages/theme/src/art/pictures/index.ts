import type { Art } from "../shapes";
import { board } from "./board";
import { columns } from "./columns";
import { compass } from "./compass";
import { door } from "./door";
import { frame } from "./frame";
import { gavel } from "./gavel";
import { lamp } from "./lamp";
import { mugs } from "./mugs";
import { sneaker } from "./sneaker";
import { star } from "./star";
import { trophy } from "./trophy";

/**
 * The things drawn on a card: one cut-paper object each, on a square of
 * `PICTURE_SIZE`. Which event gets which is `eventPicture` in `@repo/hooks`.
 */
export const PICTURES = {
  board,
  columns,
  compass,
  door,
  frame,
  gavel,
  lamp,
  mugs,
  sneaker,
  star,
  trophy,
} as const satisfies Record<string, Art>;

export type PictureName = keyof typeof PICTURES;

export const PICTURE_SIZE = 120;
