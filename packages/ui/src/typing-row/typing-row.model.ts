import type { TypingLine } from "@repo/chat-core/typing-label";
import { typingDots } from "@repo/theme/tokens";
import type { FaceProps } from "../face/face.model";

export type TypingRowProps = {
  /** Who is typing, in words; null while nobody is. */
  line: Pick<TypingLine, "parts" | "spoken"> | null;
  /** The first two of them. */
  faces: readonly (Pick<FaceProps, "name" | "src" | "tint"> & { id: string })[];
  /**
   * Where the page's own name already says who, only a screen reader hears
   * them.
   */
  named?: boolean;
};

/** Each of the three dots, by when its turn comes, in ms. */
export const DOTS = [0, 1, 2].map((at) => at * typingDots.stagger);
