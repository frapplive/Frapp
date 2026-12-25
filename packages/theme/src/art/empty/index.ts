import { ball } from "./ball";
import { bell } from "./bell";
import { books } from "./books";
import { box } from "./box";
import { bulb } from "./bulb";
import { cabinet } from "./cabinet";
import { calendar } from "./calendar";
import { camera } from "./camera";
import { cans } from "./cans";
import { caps } from "./caps";
import { cricket } from "./cricket";
import { doghouse } from "./doghouse";
import { door } from "./door";
import { flashlight } from "./flashlight";
import { folder } from "./folder";
import { garden } from "./garden";
import { gavel } from "./gavel";
import { hammock } from "./hammock";
import { hooks } from "./hooks";
import { lights } from "./lights";
import { megaphone } from "./megaphone";
import { nametags } from "./nametags";
import { notes } from "./notes";
import { pins } from "./pins";
import { polaroids } from "./polaroids";
import { shelf } from "./shelf";
import { street } from "./street";
import { tags } from "./tags";
import type { EmptyArt } from "../shapes";

/**
 * The empty screens' pictures (#9088): one small night scene for each kind of
 * place, with the thing the place is missing outlined in gold. Which place
 * shows which, with its line and its button, is `EMPTY_PLACES` in
 * `@repo/validation`.
 */
export const EMPTY_ART = {
  ball,
  bell,
  books,
  box,
  bulb,
  cabinet,
  calendar,
  camera,
  cans,
  caps,
  cricket,
  doghouse,
  door,
  flashlight,
  folder,
  garden,
  gavel,
  hammock,
  hooks,
  lights,
  megaphone,
  nametags,
  notes,
  pins,
  polaroids,
  shelf,
  street,
  tags,
} as const satisfies Record<string, EmptyArt>;

export type EmptyArtName = keyof typeof EMPTY_ART;

export { ART_HEIGHT, ART_WIDTH, type EmptyArt } from "../shapes";
