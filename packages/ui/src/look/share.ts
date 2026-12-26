/** A share as a width, never past either end. */
export const wide = (share: number) =>
  `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%` as const;
