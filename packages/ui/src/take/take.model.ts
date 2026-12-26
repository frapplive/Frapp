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
