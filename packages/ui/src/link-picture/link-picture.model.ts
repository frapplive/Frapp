import type { ReactNode } from "react";

export type LinkPictureProps = {
  /**
   * Its picture's address, `null` while that is on its way: the room is held,
   * so the words beside it never shift. Left out where it has none.
   */
  src?: string | null;
  /** What it is, where it has no picture. */
  mark: ReactNode;
};
