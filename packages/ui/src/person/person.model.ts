import type { ReactNode } from "react";

export type PersonProps = {
  /** Their face, at `faceStrip`. */
  face: ReactNode;
  /** What they are called for short: "Devin". */
  name: string;
  /** What they do: "Vice president". */
  line?: string;
  /** Why a press on them does nothing, among others it opens: "No email". */
  note?: string;
};
