import type { ReactNode } from "react";

export type PersonProps = {
  /** Their face, at `faceStrip`. */
  face: ReactNode;
  /** What they are called for short: "Devin". */
  name: string;
  /** What they do: "Vice president". */
  line?: string;
};
