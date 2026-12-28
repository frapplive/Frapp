import type { ReactNode } from "react";
import type { FoldLineProps } from "../fold-line/fold-line.model";
import type { SymbolName } from "../symbol/symbol.model";

type Sized = {
  /** In web's sidebar. */
  small?: boolean;
};

export type RecapProps = Sized & {
  title: string;
  /** "since yesterday 9:40 PM". */
  since: string;
  close: { label: string; word: string; onPress: () => void };
  /** A `RecapLine` each, and a `RecapFoot`, or a `RecapLoading`. */
  children: ReactNode;
};

/** One thing that happened. A press opens it. */
export type RecapLineProps<Entry> = Sized & {
  symbol: SymbolName;
  /** It is addressed to them. */
  forYou?: boolean;
  says: string;
  /** Where it was said, and by whom; or the last words there. */
  from?: string | null;
  /** `says` is a channel's name, with how often it mentions them. */
  channel?: { mentions: number };
  track: string;
  menu?: readonly Entry[];
  onPress: () => void;
};

export type RecapFootProps = Sized & {
  /** What shows the rest of the lines, where there are more. */
  more?: Omit<FoldLineProps, "small"> | null;
  /** Who wrote the lines. */
  whose: string;
};

export type RecapLoadingProps = Sized & { label: string };

/** The lines a loading card holds room for: as many as it opens with. */
export const LOADING_LINES = [0, 1, 2] as const;

/** What a line's red count says to a screen reader. */
export const mentionsSaid = (channel: RecapLineProps<never>["channel"]) => {
  const count = channel?.mentions ?? 0;
  if (count === 0) return null;
  return count === 1 ? "1 mention" : `${count} mentions`;
};

export const linePicks = ({
  small,
  forYou,
  channel,
}: Pick<RecapLineProps<never>, "small" | "forYou" | "channel">) =>
  ({
    size: small ? "small" : undefined,
    ink: forYou ? "bad" : undefined,
    says: channel ? "channel" : undefined,
  }) as const;
