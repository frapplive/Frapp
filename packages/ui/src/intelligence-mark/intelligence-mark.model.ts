/**
 * The type role of the words it stands with: `label` in a dense row, `body` in
 * a header's pill or a line, `bodyLarge` as a row's title, `title` as a pane's
 * header.
 */
export type MarkSize = "label" | "body" | "bodyLarge" | "title";

export type IntelligenceMarkProps = { size?: MarkSize };

export type WithMarkProps = IntelligenceMarkProps & {
  /** Words that may say the name: "Ask Frapp Intelligence about …". */
  words: string;
};

export const markPicks = (size: MarkSize = "body") => ({
  size: size === "body" ? undefined : size,
});
