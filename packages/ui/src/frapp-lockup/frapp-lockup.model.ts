/** `large` stands over the words beside the house, on a computer. */
export type FrappLockupProps = { size?: "base" | "large" };

export const frappLockupPicks = ({ size }: FrappLockupProps) =>
  ({ size: size === "large" ? size : undefined }) as const;
