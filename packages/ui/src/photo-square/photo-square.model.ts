import type { ReactNode } from "react";

export type PhotoSquareProps = {
  /** The photo, filling the square. `null` holds its place with a symbol. */
  picture: ReactNode;
  /** A print on a tile, whose corner is tighter. */
  small?: boolean;
  /** Drawn over it: the mark of one that is picked. */
  children?: ReactNode;
};

export const photoSquarePicks = ({ small }: Pick<PhotoSquareProps, "small">) =>
  ({ size: small ? "small" : undefined }) as const;
