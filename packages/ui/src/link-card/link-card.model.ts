import { size } from "@repo/theme/tokens";
import type { ReactNode } from "react";

export type LinkCardVideo = {
  /** Taller than wide, as a reel or a TikTok is. */
  portrait: boolean;
  /** What its play button says. */
  says: string;
  onPlay: () => void;
  /** The provider's player, once it is playing. */
  player: ReactNode | null;
};

export type LinkCardProps = {
  /** Whose page it is: "YouTube". */
  site: string;
  title: string | null;
  about: string | null;
  /**
   * The page's picture. `null` holds its place while it is on the way; left
   * out, there is none.
   */
  picture?: ReactNode;
  /** A video that plays right here, over its picture. */
  video?: LinkCardVideo;
};

/** The shape of the picture a page offers, held before it loads. */
const PAGE = 1.91;

export const pictureShape = {
  width: "100%",
  aspectRatio: PAGE,
} as const;

/** Known before its picture is, so a finger always has it. */
const minHeight = size.touch;

/**
 * A video's own shape before and after it starts, so the row doesn't move. A
 * tall one is narrower than the card, so a whole one fits on a screen.
 */
export const videoShape = (portrait: boolean) =>
  portrait
    ? ({ width: "70%", minHeight, aspectRatio: 9 / 16 } as const)
    : ({
        width: "100%",
        minHeight,
        aspectRatio: 16 / 9,
      } as const);
