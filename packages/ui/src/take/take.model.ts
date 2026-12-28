export type TakeProps = {
  /** On it: "Claim". */
  word: string;
  /** It can't be pressed right now. */
  held?: boolean;
  /** One that may be left alone: a shade of its card, not gold. */
  quiet?: boolean;
};

export const takePicks = ({ held, quiet }: TakeProps) =>
  ({
    tone: quiet ? "quiet" : undefined,
    button: held ? "held" : undefined,
  }) as const;

/** A card's gold button, and what a press on it does. */
export type CardTake = {
  /** On it: "Claim". */
  word: string;
  /** All it does, for a screen reader: "Claim Set up tables". */
  label: string;
  /** What its press is recorded under. */
  track: string;
  /** Why it can't be pressed now: greyed, and a press says it. */
  unmet: string | null;
  pending: boolean;
  onPress: () => void;
};
