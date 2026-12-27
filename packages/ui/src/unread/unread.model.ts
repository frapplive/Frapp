import { countLabel } from "@repo/validation";

/**
 * How many things address someone. `small` on a channel's row and in the bar,
 * `base` on a row of web's sidebar.
 */
export type UnreadCountProps = { count: number; size?: "small" | "base" };

/** The words in a count, or none where there is nothing to count. */
export const unreadLabel = (count: number) =>
  count > 0 ? countLabel(count) : null;
