import type { Art } from "../shapes";
import { bell } from "./bell";
import { board } from "./board";
import { bunting } from "./bunting";
import { cake } from "./cake";
import { camera } from "./camera";
import { checkedNote } from "./checked-note";
import { columns } from "./columns";
import { compass } from "./compass";
import { corkBoard } from "./cork-board";
import { door } from "./door";
import { drawer } from "./drawer";
import { frame } from "./frame";
import { gavel } from "./gavel";
import { house } from "./house";
import { keyRack } from "./key-rack";
import { keys } from "./keys";
import { lamp } from "./lamp";
import { lanyard } from "./lanyard";
import { mailbox } from "./mailbox";
import { mugs } from "./mugs";
import { nameTag } from "./name-tag";
import { padlock } from "./padlock";
import { papers } from "./papers";
import { punchClock } from "./punch-clock";
import { sneaker } from "./sneaker";
import { star } from "./star";
import { suggestionBox } from "./suggestion-box";
import { trophy } from "./trophy";

/**
 * The things drawn on a card or beside a phone page's name: one cut-paper
 * object each, on a square of `PICTURE_SIZE`. Which event gets which is
 * `eventPicture` in `@repo/hooks`.
 */
export const PICTURES = {
  bell,
  board,
  bunting,
  cake,
  camera,
  checkedNote,
  columns,
  compass,
  corkBoard,
  door,
  drawer,
  frame,
  gavel,
  house,
  keyRack,
  keys,
  lamp,
  lanyard,
  mailbox,
  mugs,
  nameTag,
  padlock,
  papers,
  punchClock,
  sneaker,
  star,
  suggestionBox,
  trophy,
} as const satisfies Record<string, Art>;

export type PictureName = keyof typeof PICTURES;

export const PICTURE_SIZE = 120;
