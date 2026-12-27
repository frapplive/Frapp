import { SHAPE_SET_ORDER } from "@repo/theme/tokens";
import {
  PICTURE_PANES,
  type DensityPictureProps,
} from "./density-picture.model";
import type { densityPictureLook } from "./density-picture.look";

type Part = keyof typeof densityPictureLook.parts;

export const densityPictureStates: Record<string, DensityPictureProps> =
  Object.fromEntries(SHAPE_SET_ORDER.map((density) => [density, { density }]));

export const DENSITY_PICTURE_DRAWS: Part[] = [
  "page",
  ...PICTURE_PANES.flatMap((rows): Part[] => [
    "pane",
    ...rows.flatMap((): Part[] => ["row", "face", "lines", "line", "line"]),
  ]),
];
