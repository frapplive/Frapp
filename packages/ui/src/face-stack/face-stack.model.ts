import type { ReactNode } from "react";

/**
 * Faces side by side, each over the last: who has a task for several, at a
 * row's end.
 */
export type FaceStackProps = {
  /**
   * The page's own ground round each, so they stand off a photo or off each
   * other.
   */
  ringed?: boolean;
  children: ReactNode;
};

/** How the face at this place in the stack is drawn, on a page of this ground. */
export const stackedPicks = <Ground extends "pane" | "ground">(
  at: number,
  ringed: boolean,
  ground: Ground,
) =>
  ({
    over: at === 0 ? undefined : ringed ? "ring" : "face",
    ring: ringed ? ground : undefined,
  }) as const;
