export type ChoiceMarkProps = {
  /** How many may be picked: `round` for one, `square` for any. */
  shape: "round" | "square";
  checked: boolean;
  /** What it is a tick for is overdue. */
  late?: boolean;
  /** It can't be picked now. */
  disabled?: boolean;
};

export const choiceMarkPicks = ({
  shape,
  checked,
  late,
  disabled,
}: ChoiceMarkProps) =>
  ({
    shape,
    state: checked ? "checked" : late ? "late" : undefined,
    now: disabled ? "held" : undefined,
  }) as const;
