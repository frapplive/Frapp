import type { ReactNode } from "react";

/** A code in its own squares (`drawQr` in `@repo/formatting/qr`). */
export type CodeDrawing = {
  side: number;
  /** The white round it. */
  quiet: number;
  path: string;
  /** Where a mark goes, or null for a code with none. */
  mark: { at: number; size: number; corner: number } | null;
};

export type ScanCodeProps = {
  drawing: CodeDrawing;
  /** What a screen reader hears: what it is a code for. */
  label: string;
  /** Whose code it is, in the middle: it fills the square it is given. */
  mark?: ReactNode;
  /** On a card; none fills what holds it. */
  size?: "phone" | "small" | "web";
};

/** The squares a drawing shows, its white included. */
export const codeView = ({ side, quiet }: CodeDrawing) =>
  `${-quiet} ${-quiet} ${side + quiet * 2} ${side + quiet * 2}`;

/** Where the mark sits on the tile, as shares of it. */
export function markPlace({ side, quiet, mark }: CodeDrawing) {
  if (!mark) return null;
  const across = side + quiet * 2;
  const share = (squares: number) => `${(squares / across) * 100}%` as const;
  return {
    top: share(quiet + mark.at),
    left: share(quiet + mark.at),
    width: share(mark.size),
    height: share(mark.size),
    borderRadius: `${(mark.corner / mark.size) * 100}%`,
  } as const;
}
