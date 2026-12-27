/** The star every rating is drawn with, in a 24 box. */
export const STAR =
  "M12 2.5L14.9 8.7L21.6 9.5L16.6 14.1L18 20.8L12 17.4L6 20.8L7.4 14.1L2.4 9.5L9.1 8.7Z";
export const STAR_BOX = "0 0 24 24";

export type RatingProps = {
  /** "4.0", or nothing where nobody has rated yet. */
  average: string | null;
  /** "from 5 ratings", or "No ratings yet". */
  from?: string;
  /** On a colored card, on the color itself, or at the end of a row. */
  on: "card" | "stub" | "row";
  /** In words, where nothing around it says it: "Rated 4.0 of 5". */
  label?: string;
};
