import { useEffect, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { color, opacity, radius, size, space, text } from "../theme";
import { useAccent } from "./provider";

/** Only the digits, at most `length` of them. */
export function codeDigits(text: string, length: number): string {
  return text.replace(/\D/g, "").slice(0, length);
}

/**
 * What the phone's keyboard offers the code from: iOS reads Mail
 * (`textContentType="oneTimeCode"`), Android's autofill asks for an
 * `sms-otp`, which its keyboards also fill from an email's code.
 */
export const ONE_TIME_CODE_AUTOFILL = {
  textContentType: "oneTimeCode",
  autoComplete: Platform.OS === "android" ? "sms-otp" : "one-time-code",
} as const;

/**
 * An emailed code as one box per digit (`N-PhoneStates` 1), web's
 * `frapp/ui/code-boxes.tsx` on the phone. One field holds the code under
 * the boxes, so the keyboard's suggestion from Mail, a paste or typing all
 * fill it the same way; a press on any box puts the caret back in it.
 * `glow="gold"` lights the last filled box in Frapp's gold, where Frapp
 * speaks before it knows the chapter, never the chapter colour.
 */
export function CodeBoxes({
  value,
  onChange,
  length,
  label,
  invalid = false,
  disabled = false,
  autoFocus = false,
  glow,
  start = false,
  onComplete,
}: {
  value: string;
  onChange: (value: string) => void;
  length: number;
  /** What the code is, for a screen reader: "6-digit code". */
  label: string;
  invalid?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  glow?: "gold";
  /**
   * The boxes start at the leading edge, under a title that does (sign-in's
   * code step); otherwise they are centred, as in a panel or a dialog.
   */
  start?: boolean;
  /** Called with the code once the last box is filled. */
  onComplete?: (code: string) => void;
}) {
  const accent = useAccent();
  const field = useRef<TextInput>(null);
  const [focused, setFocused] = useState(autoFocus);
  // The box the last digit went into, while the code is being typed.
  const lit = glow === "gold" && value.length > 0 ? value.length - 1 : null;
  // The box the next digit goes into.
  const next = Math.min(value.length, length - 1);
  // Back into the field when the code is cleared and it answers again (a
  // wrong code), so the keyboard returns without a tap: making the field
  // not editable while it was checked dropped it (#6564 review).
  useEffect(() => {
    if (autoFocus && !disabled && value === "") field.current?.focus();
  }, [autoFocus, disabled, value]);

  return (
    <Pressable
      accessible={false}
      disabled={disabled}
      onPress={() => field.current?.focus()}
      style={[styles.row, start && styles.start, disabled && styles.disabled]}
    >
      {Array.from({ length }, (_, at) => (
        <View
          key={at}
          testID={lit === at ? "code-box-lit" : `code-box-${at}`}
          style={[
            styles.box,
            focused && at === next && { borderColor: accent.text },
            lit === at && styles.lit,
            invalid && styles.invalid,
          ]}
        >
          <Text style={styles.digit}>{value[at] ?? ""}</Text>
        </View>
      ))}
      <TextInput
        ref={field}
        accessibilityLabel={label}
        value={value}
        autoFocus={autoFocus}
        editable={!disabled}
        keyboardType="number-pad"
        {...ONE_TIME_CODE_AUTOFILL}
        maxLength={length}
        caretHidden
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChangeText={(typed) => {
          const digits = codeDigits(typed, length);
          onChange(digits);
          // Six digits typed, pasted or filled go at once.
          if (digits.length === length) onComplete?.(digits);
        }}
        style={styles.field}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "center", gap: space[2] },
  start: { justifyContent: "flex-start" },
  disabled: { opacity: opacity.disabled },
  box: {
    width: size.controlLarge,
    height: size.controlLarge,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.control,
    borderWidth: 1,
    // The field's fill, no outline at rest (#8315).
    borderColor: color.clear,
    backgroundColor: color.fillControl,
  },
  lit: { borderColor: color.houseGold, backgroundColor: color.houseGoldWash },
  invalid: { borderColor: color.badEdge },
  digit: { ...text("bodyLarge", "bold"), color: color.text },
  // Over the boxes and see-through, so a press lands in it and the
  // keyboard's suggestion fills it; nothing of it is drawn.
  field: { ...StyleSheet.absoluteFill, opacity: 0 },
});
