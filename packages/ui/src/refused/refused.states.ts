import type { RefusedProps } from "./refused.model";

export const refusedStates: Record<string, RefusedProps> = {
  "a code that isn't right": { children: "That code isn't right." },
  "nothing yet": { children: null },
};
