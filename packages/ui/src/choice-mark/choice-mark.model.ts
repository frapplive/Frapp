export type ChoiceMarkProps = {
  /** How many may be picked: `round` for one, `square` for any. */
  shape: "round" | "square";
  checked: boolean;
  /** It can't be picked now. */
  disabled?: boolean;
};

export const choiceMarkPicks = ({
  shape,
  checked,
  disabled,
}: ChoiceMarkProps) =>
  ({
    shape,
    state: checked ? "checked" : undefined,
    now: disabled ? "held" : undefined,
  }) as const;
