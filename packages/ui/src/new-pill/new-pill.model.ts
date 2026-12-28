import { MARK_AS_READ_LABEL } from "@repo/hooks/channel-row-actions";
import {
  newMessagesCountLabel,
  newMessagesPillLabel,
} from "@repo/hooks/new-messages";

export type NewPillProps = {
  /** How many messages the reader hasn't read. */
  count: number;
  /** Which way the first of them is, out of view. */
  direction: "up" | "down";
};
/** Both of its presses, and what each says. */
export const newPillDrawn = ({ count, direction }: NewPillProps) =>
  ({
    jump: {
      words: newMessagesCountLabel(count),
      says: newMessagesPillLabel(count, direction),
      symbol: direction === "up" ? "arrowUp" : "arrowDown",
      track: "New messages: jump",
    },
    read: { words: MARK_AS_READ_LABEL },
  }) as const;
