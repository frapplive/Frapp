import type { ReactNode } from "react";

export type ChannelFactProps = {
  label: string;
  /** The answer in words; `children` draw any other. */
  value?: string;
  /**
   * How `children` stand: a `control` centered on the row, not on the label's
   * line, or `under` the label with the whole row to itself.
   */
  answer?: "control" | "under";
  children?: ReactNode;
};
