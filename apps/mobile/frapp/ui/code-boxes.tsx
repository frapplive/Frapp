import { useEffect, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { typedCode } from "@repo/validation";
import {
  color,
  motion,
  opacity,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { phoneMoveTimer } from "./content-ready";
import { useOnHouse } from "@repo/ui/phone/stands-on";
import { useAccent, useUi } from "@repo/ui/phone/around";

/**
 * What the phone's keyboard offers the code from: iOS reads Mail
 * (`textContentType="oneTimeCode"`), Android's autofill asks for an
 * `sms-otp`, which its keyboards also fill from an email's code.
 */
export const ONE_TIME_CODE_AUTOFILL = {
  textContentType: "oneTimeCode",
  autoComplete: Platform.OS === "android" ? "sms-otp" : "one-time-code",
} as const;

/** How far the boxes go each way when a code is wrong. */
const SHAKE = [-space[2], space[1.5], -space[1], space[0.5], 0];

/**
 * An emailed code as one box per digit, across the whole width (Paul,
 * 2026-12-23: "Email code should take full width not be left justified"). One
 * field holds the code under the boxes, so the keyboard's suggestion from Mail,
 * a paste or typing all fill it the same way; a press on any box puts the caret
 * back in it. A box with a digit in it is edged in Frapp's gold over the house,
 * since Frapp speaks there before it knows the chapter, and all of them are
 * while it is checked.
 *
 * The field keeps the keyboard while a code is checked and after a wrong one:
 * it is never made read-only, which on a phone puts the keyboard away. What is
 * typed while it is checked is left out.
 */
export function CodeBoxes({
  value,
  onChange,
  length,
  label,
  checking = false,
  wrong = 0,
  invalid = false,
  error = null,
  autoFocus = false,
  onComplete,
}: {
  value: string;
  onChange: (value: string) => void;
  length: number;
  /** What the code is, for a screen reader: "6-digit code". */
  label: string;
  /** The whole code is in, and on its way to being checked. */
  checking?: boolean;
  /** How many codes were wrong. Each one more shakes the boxes. */
  wrong?: number;
  invalid?: boolean;
  /** Why it is `invalid`, for a screen reader that lands here. */
  error?: string | null;
  autoFocus?: boolean;
  /** Called with the code once the last box is filled. */
  onComplete?: (code: string) => void;
}) {
  const { reduceMotion } = useUi();
  const accent = useAccent();
  const onHouse = useOnHouse();
  const field = useRef<TextInput>(null);
  const [focused, setFocused] = useState(autoFocus);
  // The box the next digit goes into.
  const next = Math.min(value.length, length - 1);

  const aside = useSharedValue(0);
  const shaken = useRef(wrong);
  useEffect(() => {
    if (shaken.current === wrong) return;
    shaken.current = wrong;
    if (reduceMotion) return;
    const step = { duration: motion.context.duration / SHAKE.length };
    aside.set(withSequence(...SHAKE.map((to) => withTiming(to, step))));
  }, [wrong, reduceMotion, aside]);
  const shake = useAnimatedStyle(() => ({
    transform: [{ translateX: aside.get() }],
  }));

  const edge = (at: number) => {
    // After a wrong code too: it is where the next one is typed.
    if (focused && !checking && at === next) {
      return onHouse ? color.text : accent.text;
    }
    if (invalid) return onHouse ? color.bad : color.badEdge;
    if (!onHouse) return color.clear;
    return checking || at < value.length ? color.houseGold : color.controlEdge;
  };

  return (
    <Pressable accessible={false} onPress={() => field.current?.focus()}>
      <Animated.View style={[styles.row, shake]}>
        {Array.from({ length }, (_, at) => (
          <View
            key={at}
            testID={`code-box-${at}`}
            style={[
              styles.box,
              onHouse && styles.onHouse,
              { borderColor: edge(at) },
            ]}
          >
            <Text style={styles.digit}>{value[at] ?? ""}</Text>
          </View>
        ))}
      </Animated.View>
      <TextInput
        ref={field}
        accessibilityLabel={error ? `${label}, ${error}` : label}
        accessibilityState={{ busy: checking }}
        value={value}
        autoFocus={autoFocus}
        keyboardType="number-pad"
        keyboardAppearance="dark"
        {...ONE_TIME_CODE_AUTOFILL}
        caretHidden
        // Always after the last digit: a press on a box would put it among them.
        selection={{ start: value.length, end: value.length }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChangeText={(typed) => {
          const code = typedCode(typed, value, length);
          if (checking || code === null) return;
          // The last digit is what sends it, and the keyboard's keys are no
          // touches: the wait for what it opens begins here.
          if (code.length === length) phoneMoveTimer.press();
          onChange(code);
          if (code.length === length) onComplete?.(code);
        }}
        style={styles.field}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space[2] },
  box: {
    flex: 1,
    height: size.codeBox,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.group,
    borderWidth: 1,
    backgroundColor: color.fillControl,
  },
  onHouse: { backgroundColor: color.onHouseField },
  digit: {
    ...text("displaySmall", "semibold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  // Over the boxes, and never `opacity: 0`: iOS lets nobody press or paste
  // into a field it can't see.
  field: {
    ...StyleSheet.absoluteFill,
    color: color.clear,
    opacity: opacity.unseen,
  },
});
