export type ChoiceMarkProps = {
  /** How many may be picked: `round` for one, `square` for any. */
  shape: "round" | "square";
  checked: boolean;
  /** What it is a tick for is overdue. */
  late?: boolean;
  /** What it stands over, where that isn't the page. */
  on?: "photo";
  /** It can't be picked now. */
  disabled?: boolean;
};

/** The mark as a press of its own: Mark done on a task, Mark joined on a card. */
export type CircleButtonProps = {
  /** What a press does, and to whose or which, for a screen reader. */
  label: string;
  /** The name its presses are recorded under. */
  track: string;
  overdue?: boolean;
  done?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

export const choiceMarkPicks = ({
  shape,
  checked,
  late,
  on,
  disabled,
}: ChoiceMarkProps) =>
  ({
    shape,
    on,
    state: checked ? "checked" : late ? "late" : undefined,
    now: disabled ? "held" : undefined,
  }) as const;
