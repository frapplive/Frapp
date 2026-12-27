import { createContext, useContext, useState } from "react";
import type { TextInputProps } from "react-native";
import { useOnHouse } from "../stands-on/stands-on.phone";
import { filledPicks } from "./filled";

/** What the `Field` around a control says about it, or `null` outside one. */
export type FieldControl = {
  /** Ties the control to its label for a screen reader (Android). */
  labelId: string;
  label: string;
  /** What is wrong, while it stands: a screen reader hears it with the label. */
  error: string | null;
  invalid: boolean;
};

const FieldControlContext = createContext<FieldControl | null>(null);
export const FieldControlProvider = FieldControlContext.Provider;
export const useFieldControl = () => useContext(FieldControlContext);

/**
 * What every text control shares: how it is drawn while it is typed in or
 * wrong, and its name for a screen reader. While an error stands the name
 * carries it ("Major, Add your major"): iOS has no way to tie a description to
 * a control, and a hint can be turned off in VoiceOver. A name the screen
 * passes itself replaces the label's, and still carries the error.
 */
export function useControl({
  accessibilityLabel,
  invalid = false,
  onFocus,
  onBlur,
}: Pick<TextInputProps, "onFocus" | "onBlur" | "accessibilityLabel"> & {
  /** Wrong, where no `Field` around it says so. */
  invalid?: boolean;
}) {
  const field = useFieldControl();
  const onHouse = useOnHouse();
  const [focused, setFocused] = useState(false);
  const name = accessibilityLabel ?? field?.label;
  return {
    picks: {
      ...filledPicks(onHouse, invalid || Boolean(field?.invalid)),
      focus: focused ? "typing" : undefined,
    } as const,
    said: {
      accessibilityLabel:
        field?.error && name ? `${name}, ${field.error}` : name,
      accessibilityLabelledBy: field?.labelId,
    },
    onFocus: (event: Parameters<NonNullable<TextInputProps["onFocus"]>>[0]) => {
      setFocused(true);
      onFocus?.(event);
    },
    onBlur: (event: Parameters<NonNullable<TextInputProps["onBlur"]>>[0]) => {
      setFocused(false);
      onBlur?.(event);
    },
  };
}
