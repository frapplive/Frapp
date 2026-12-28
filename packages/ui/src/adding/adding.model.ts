/** The line at a list's foot that adds one more: "Add a decision". */
export type AddingProps = { words: string };

export type AddMoreProps = AddingProps & {
  /** The name its presses are recorded under. */
  track: string;
  onPress: () => void;
};
