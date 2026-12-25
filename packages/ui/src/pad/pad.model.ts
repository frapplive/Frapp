import type { ReactNode } from "react";
import type { BoxState } from "../box/box.model";

export type PadProps = { children: ReactNode };

export type PadHeadingProps = {
  children: ReactNode;
  count?: string | null;
  /** What is under it is past its day. */
  late?: boolean;
};

export type PadLineProps = {
  title: ReactNode;
  /** When it is wanted, or when it was done. */
  when?: string;
  late?: boolean;
  box: BoxState;
  /** What it opens is open beside it. */
  current?: boolean;
};

/** The thread along the binding: how long a stitch is, and how far apart. */
export const STITCHES = "7 5";
export const STITCH_WIDTH = 1.5;
