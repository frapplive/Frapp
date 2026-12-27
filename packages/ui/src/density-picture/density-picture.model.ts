import type { ShapeSetName } from "@repo/theme/tokens";

export type DensityPictureProps = { density: ShapeSetName };

/** The rows of each pane. */
export const PICTURE_PANES = [
  ["a", "b"],
  ["c", "d"],
] as const;
