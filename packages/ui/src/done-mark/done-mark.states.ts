import type { DoneMarkProps } from "./done-mark.model";

export const doneMarkStates: Record<string, DoneMarkProps> = {
  "still to do": { done: false },
  done: { done: true },
};
