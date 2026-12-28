import { SUGGESTION_WORDS as WORDS } from "@repo/validation";

export type UpvoteProps = {
  count: number;
  /** Yours is one of them. */
  yours: boolean;
  onPress: () => void;
};

/** What a press on an upvote is recorded as, wherever it is drawn. */
export const UPVOTE_TRACK = "Upvote";

export const upvoteDrawn = ({
  count,
  yours,
}: Pick<UpvoteProps, "count" | "yours">) =>
  ({
    figure: count.toLocaleString("en-US"),
    counted: WORDS.upvoteCount(count),
    /** What it is now: Upvote, or Your upvote. */
    word: yours ? WORDS.upvoted : WORDS.upvote,
    yours: yours ? "on" : undefined,
  }) as const;
