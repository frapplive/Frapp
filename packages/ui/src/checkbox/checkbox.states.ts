import type { CheckboxProps } from "./checkbox.model";

type State = Pick<CheckboxProps, "checked" | "disabled" | "quiet">;

/** Every state a checkbox can be in; a radio's are the first two. */
export const checkboxStates: Record<string, State> = {
  "not ticked": { checked: false },
  ticked: { checked: true },
  "ticked, and done with": { checked: true, quiet: true },
  "not ticked, and it can't change": { checked: false, disabled: true },
  "ticked, and it can't change": { checked: true, disabled: true },
};
