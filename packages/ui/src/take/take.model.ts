export type TakeProps = {
  /** On it: "Claim". */
  word: string;
  /** It can't be pressed right now. */
  held?: boolean;
};

export const takePicks = ({ held }: TakeProps) =>
  ({ button: held ? "held" : undefined }) as const;
