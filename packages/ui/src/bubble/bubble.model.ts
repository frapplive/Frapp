export type BubbleProps = {
  /** The viewer's own: at the right, in the chapter's color. */
  own?: boolean;
  /** Another of the same stack stands over it, or under it. */
  above?: boolean;
  below?: boolean;
  /** Reactions ride its lower corner. */
  chips?: boolean;
  /** Still on its way. */
  sending?: boolean;
};

export const bubblePicks = ({
  own,
  above,
  below,
  chips,
  sending,
}: BubbleProps) => {
  const side = own ? "own" : "theirs";
  return {
    side,
    above: above ? side : undefined,
    below: below ? side : undefined,
    under: chips ? "chips" : undefined,
    state: sending ? "sending" : undefined,
  } as const;
};
