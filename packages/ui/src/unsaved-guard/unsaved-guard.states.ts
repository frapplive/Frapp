import type { DraftRestoredProps } from "./unsaved-guard.model";

/** Every state the mark over a kept draft can be in. */
export const draftRestoredStates: Record<string, DraftRestoredProps> = {
  "a draft that is back": {},
  "a draft on its way out": { disabled: true },
};
