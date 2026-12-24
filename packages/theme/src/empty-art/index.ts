import { ball } from "./drawings/ball";
import { bell } from "./drawings/bell";
import { books } from "./drawings/books";
import { box } from "./drawings/box";
import { bulb } from "./drawings/bulb";
import { cabinet } from "./drawings/cabinet";
import { calendar } from "./drawings/calendar";
import { camera } from "./drawings/camera";
import { cans } from "./drawings/cans";
import { caps } from "./drawings/caps";
import { cricket } from "./drawings/cricket";
import { doghouse } from "./drawings/doghouse";
import { door } from "./drawings/door";
import { flashlight } from "./drawings/flashlight";
import { folder } from "./drawings/folder";
import { garden } from "./drawings/garden";
import { gavel } from "./drawings/gavel";
import { hammock } from "./drawings/hammock";
import { hooks } from "./drawings/hooks";
import { lights } from "./drawings/lights";
import { megaphone } from "./drawings/megaphone";
import { nametags } from "./drawings/nametags";
import { notes } from "./drawings/notes";
import { pins } from "./drawings/pins";
import { polaroids } from "./drawings/polaroids";
import { shelf } from "./drawings/shelf";
import { street } from "./drawings/street";
import { tags } from "./drawings/tags";
import type { EmptyArt } from "./shapes";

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

export { ART_HEIGHT, ART_WIDTH, type EmptyArt } from "./shapes";
export { drawArt, type DrawnArt, type DrawnShape } from "./draw";
