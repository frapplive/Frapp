export type AddLineProps = {
  /** What the field is for, for a screen reader: "Add an agenda item". */
  label: string;
  /** The row's words: "Add an item". */
  placeholder: string;
  maxLength?: number;
  disabled?: boolean;
  /** Opened by a press that asked to add one: the caret goes to it. */
  autoFocus?: boolean;
  /** The Settings entry it draws, as a row's. */
  setting?: string;
  /** Whether it was taken: a promise for one that waits on the save. */
  onAdd: (text: string) => boolean | Promise<boolean>;
};
