import type { Art } from "../shapes";
import { bell } from "./bell";
import { board } from "./board";
import { bunting } from "./bunting";
import { cake } from "./cake";
import { camera } from "./camera";
import { columns } from "./columns";
import { compass } from "./compass";
import { door } from "./door";
import { frame } from "./frame";
import { gavel } from "./gavel";
import { house } from "./house";
import { keyRack } from "./key-rack";
import { keys } from "./keys";
import { lamp } from "./lamp";
import { lanyard } from "./lanyard";
import { library } from "./library";
import { mailbox } from "./mailbox";
import { mugs } from "./mugs";
import { nameTag } from "./name-tag";
import { padlock } from "./padlock";
import { papers } from "./papers";
import { punchClock } from "./punch-clock";
import { sneaker } from "./sneaker";
import { star } from "./star";
import { suggestionBox } from "./suggestion-box";
import { taskCards } from "./task-cards";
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
  columns,
  compass,
  door,
  frame,
  gavel,
  house,
  keyRack,
  keys,
  lamp,
  lanyard,
  library,
  mailbox,
  mugs,
  nameTag,
  padlock,
  papers,
  punchClock,
  sneaker,
  star,
  suggestionBox,
  taskCards,
  trophy,
} as const satisfies Record<string, Art>;

export type PictureName = keyof typeof PICTURES;

export const PICTURE_SIZE = 120;
