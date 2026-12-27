import type { NumberFieldProps } from "./number-field.model";

type State = Pick<
  NumberFieldProps,
  "value" | "label" | "unit" | "placeholder" | "disabled" | "invalid"
>;

const at = { label: "Needs follow-up after", unit: "days" };

/** Every state a number typed in place can be in. */
export const numberFieldStates: Record<string, State> = {
  "with a number": { ...at, value: "3" },
  empty: { label: "Guests", value: "", placeholder: "No limit" },
  "with a number it can't be": { ...at, value: "0", invalid: true },
  "that can't change": { ...at, value: "3", disabled: true },
};
