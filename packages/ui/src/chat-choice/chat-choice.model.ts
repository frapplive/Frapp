import type { ReactNode } from "react";

/**
 * How many may be picked, and so what a row is: `one` is a round mark to pick
 * from several (a poll), `any` a square one, and `take` a place held or given
 * up (a sign-up), ticked after its words.
 */
export type ChoicePick = "one" | "any" | "take";

export type ChatChoicesProps = { pick: ChoicePick; children: ReactNode };

export type ChatChoiceProps = {
  pick: ChoicePick;
  label: string;
  /** What it stands at: "2 · 67%", "3 of 5", "Full". */
  count: string;
  /** From 0 to 1; none draws no bar, for a place with no limit. */
  share?: number | null;
  /** The reader's own. */
  held: boolean;
  /** Nobody can take it any more, and it isn't the reader's. */
  gone?: boolean;
  /** Nothing can be answered now. */
  off: boolean;
  /** What a press does, for a screen reader. */
  says: string;
  /** What it stands at, in words, where `says` doesn't. */
  spoken?: string;
  /** Who holds it. */
  names?: string | null;
};

/** The name its press is recorded under; its words are a member's own. */
export const CHOICE_TRACK = {
  one: "Chat card: vote",
  any: "Chat card: vote",
  take: "Chat card: place",
} as const;

/** The mark a row leads with. A place held is ticked after its words instead. */
export const CHOICE_MARK = {
  one: "round",
  any: "square",
  take: undefined,
} as const;

/** A place held is ticked right after its words. */
export const isTicked = ({
  pick,
  held,
}: Pick<ChatChoiceProps, "pick" | "held">) => held && !CHOICE_MARK[pick];

export const choicePicks = (
  it: Pick<ChatChoiceProps, "pick" | "held" | "gone">,
) =>
  ({
    held: it.held ? "yes" : undefined,
    gone: it.gone && !it.held ? "yes" : undefined,
    fills: isTicked(it) ? undefined : "yes",
  }) as const;

/** The reader's own fills solid, the rest at half strength. */
export const choiceBar = ({
  share,
  held,
}: Pick<ChatChoiceProps, "share" | "held">) =>
  share == null
    ? null
    : { share, tone: held ? undefined : ("others" as const) };
