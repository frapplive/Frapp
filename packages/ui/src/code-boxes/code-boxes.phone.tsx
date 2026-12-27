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
import { color, motion, opacity } from "@repo/theme/phone";
import { typedCode } from "@repo/validation";
import { useUi } from "../around/around.phone";
import { pressedByKey } from "../hold-content/hold-content.model";
import { chapterLook } from "../look/phone";
import { useOnHouse } from "../stands-on/stands-on.phone";
import { codeBoxesLook } from "./code-boxes.look";
import { type CodeBoxesProps, edgeOf, SHAKE } from "./code-boxes.model";

const useLook = chapterLook(codeBoxesLook);

/**
 * What the phone's keyboard offers the code from: iOS reads Mail
 * (`textContentType="oneTimeCode"`), Android's autofill asks for an
 * `sms-otp`, which its keyboards also fill from an email's code.
 */
export const ONE_TIME_CODE_AUTOFILL = {
  textContentType: "oneTimeCode",
  autoComplete: Platform.OS === "android" ? "sms-otp" : "one-time-code",
} as const;

export function CodeBoxes({
  error = null,
  ...code
}: CodeBoxesProps & {
  /** Why it is `invalid`, for a screen reader that lands here. */
  error?: string | null;
}) {
  const { value, onChange, length, label, onComplete } = code;
  const { checking = false, wrong = 0, autoFocus = false } = code;
  const { reduceMotion } = useUi();
  const onHouse = useOnHouse();
  const ui = useLook();
  const field = useRef<TextInput>(null);
  const [focused, setFocused] = useState(autoFocus);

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

  const row = ui("row");
  const digit = ui("digit");
  return (
    <Pressable accessible={false} onPress={() => field.current?.focus()}>
      <Animated.View testID={row.testID} style={[row.style, shake]}>
        {Array.from({ length }, (_, at) => (
          <View
            key={at}
            {...ui("box", {
              on: onHouse ? "house" : undefined,
              edge: edgeOf(at, { ...code, focused, onHouse }),
            })}
          >
            <Text testID={digit.testID} style={[digit.style, styles.digit]}>
              {value[at] ?? ""}
            </Text>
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
        onChangeText={(text) => {
          const typed = typedCode(text, value, length);
          if (checking || typed === null) return;
          // The last digit is what sends it, and the keyboard's keys are no
          // touches: the wait for what it opens begins here.
          if (typed.length === length) pressedByKey();
          onChange(typed);
          if (typed.length === length) onComplete?.(typed);
        }}
        style={styles.field}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  digit: { fontVariant: ["tabular-nums"] },
  // Over the boxes, and never `opacity: 0`: iOS lets nobody press or paste
  // into a field it can't see.
  field: {
    ...StyleSheet.absoluteFill,
    color: color.clear,
    opacity: opacity.unseen,
  },
});
