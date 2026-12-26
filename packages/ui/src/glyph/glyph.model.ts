/** The small marks our parts draw themselves, each a line in a 24 box. */
export const GLYPHS = {
  plus: "M12 5V19M5 12H19",
  cross: "M7 7L17 17M17 7L7 17",
  check: "M5.5 12.5L10 17L18.5 7.5",
  dash: "M7 12H17",
} as const;
export const GLYPH_BOX = "0 0 24 24";

export type GlyphName = keyof typeof GLYPHS;
export type GlyphProps = {
  name: GlyphName;
  /** The ink of what it stands on. */
  tone: "ink" | "card" | "page" | "good";
  /** One inside a disc. */
  size?: "small";
};
export const glyphPicks = ({ tone, size }: GlyphProps) =>
  ({ frame: { size }, pen: { tone, size } }) as const;
/** Heavier where it is smaller, so both read as one hand's. */
export const penWidth = ({ size }: GlyphProps) => (size ? 2.8 : 2);
