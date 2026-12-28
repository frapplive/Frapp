import { UNREAD_JUMP_WORDS } from "@repo/validation";

export type UnreadPillProps = {
  /** Which way the unread one is, out of view. */
  side: "above" | "below";
};

/** The name its presses are recorded under. */
export const UNREAD_PILL_PRESS = "Unread channel: jump";

export const unreadPillDrawn = (side: UnreadPillProps["side"]) =>
  ({
    symbol: side === "above" ? "arrowUp" : "arrowDown",
    words: UNREAD_JUMP_WORDS[side],
  }) as const;
