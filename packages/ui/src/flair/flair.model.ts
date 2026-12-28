import {
  HOLLY_SPRIG,
  menorahGlyph,
  type FlairGlyph,
} from "@repo/chat-core/holiday-flair";

export type NameFlairProps = {
  /** Lit candles during Hanukkah, else null: a sprig of holly. */
  candles: number | null;
};

/** The season's mark that night: holly, or a menorah lit to it. */
export const markOf = ({ candles }: NameFlairProps): FlairGlyph =>
  candles === null ? HOLLY_SPRIG : menorahGlyph(candles);

export const boxOf = ({ viewBox: { width, height } }: FlairGlyph) => ({
  viewBox: `0 0 ${width} ${height}`,
  /** Its own proportions, so one side from a token sets both. */
  aspect: width / height,
});
/** How far the hat tips over the face, in degrees. */
export const HAT_TILT = 12;
