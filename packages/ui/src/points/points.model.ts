import type { ReactNode } from "react";
import type { Slot } from "../look/slot";

export type PointsProps = {
  /** `Point` each. */
  children: ReactNode;
};

/** `At` is what its words wear: classes on web, a style on the phone. */
export type PointProps<At> = {
  /** The line, or the field it is being written in. */
  words: Slot<At>;
};
