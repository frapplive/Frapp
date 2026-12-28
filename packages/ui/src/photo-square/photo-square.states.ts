import type { PhotoSquareProps } from "./photo-square.model";

export const photoSquareStates: Record<
  string,
  Pick<PhotoSquareProps, "small">
> = {
  "in a grid": {},
  "a print on a tile": { small: true },
};
