import type { BubbleProps } from "./bubble.model";

export const bubbleStates: Record<string, BubbleProps> = {
  "a lone one": {},
  "the first of a stack": { below: true },
  "the last of a stack, with reactions": { above: true, chips: true },
  "your own, in the middle of a stack": { own: true, above: true, below: true },
  "your own, on its way": { own: true, sending: true },
};
