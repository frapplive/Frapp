/** One thing agreed to or picked, with its words beside it. */
export type CheckboxProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Its answer can't change now. The words stay as they are to read. */
  disabled?: boolean;
  /** What its words say is done with: they are quieter. */
  quiet?: boolean;
  /** Its recorded name when its words are built at runtime (`press-name`). */
  track?: string;
};

/** One answer of several where only one is picked. */
export type RadioProps = {
  checked: boolean;
  onPick: () => void;
  /** As a checkbox's. */
  track?: string;
};
