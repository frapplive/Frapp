import type { ReactElement, ReactNode } from "react";

/** Wraps a part in whatever a press on it does. */
export type Around = (drawn: ReactElement) => ReactNode;

/** A part as it is, for one a press does nothing on. */
export const asDrawn: Around = (drawn) => drawn;

/**
 * Words, or what a caller draws in their place, dressed as they are: a field
 * that is written on the paper itself.
 */
export type Slot<At> = string | ((at: At) => ReactNode);
