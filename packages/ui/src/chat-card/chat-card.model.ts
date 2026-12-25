import type { ReactNode } from "react";
import type { eventTypeColor } from "@repo/theme/tokens";

export type ChatCardProps = {
  /**
   * An event's stripe down the left, in its type's colour, or `"plain"` where
   * it has none. Polls and tasks have no stripe.
   */
  stripe?: keyof typeof eventTypeColor | "plain";
  /** The card is a list of rows, which bring their own room. */
  flush?: boolean;
  children: ReactNode;
};

/** What decides how the card is drawn, worked out once for both drawings. */
export function chatCardPicks({
  stripe,
  flush = false,
}: Pick<ChatCardProps, "stripe" | "flush">) {
  return {
    holds: flush ? "rows" : stripe ? "striped" : "words",
    stripe,
  } as const;
}
