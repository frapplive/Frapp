export type ShownWordSaid = {
  words: string;
  /** In the chapter's color: a filter narrows what is shown. */
  lit?: boolean;
  /** What it is of, for a screen reader: "Whose tasks". */
  label: string;
  /** The name its presses are recorded under. */
  track: string;
};

/** "Whose tasks, Mine": what it is of, then what is showing. */
export const shownWordSays = ({
  label,
  words,
}: Pick<ShownWordSaid, "label" | "words">) => `${label}, ${words}`;
