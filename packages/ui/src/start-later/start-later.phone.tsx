import { space } from "@repo/theme/phone";
import { Pressable, StyleSheet, Text } from "react-native";
import { colorsOf, phoneLook } from "../look/phone";
import { pressState, pressTag } from "../press-name/press-name.phone";
import { startLaterLook } from "./start-later.look";
import { startLaterIs, type StartLaterProps } from "./start-later.model";

const ui = phoneLook(startLaterLook);
const words = ui("words");

/** The quiet way on, under a step's main button: never a second full one. */
export function Later({
  label,
  lead,
  held = false,
  track = label,
  strong,
  onPress,
}: StartLaterProps & { onPress: () => void }) {
  const at = (pressed: boolean) =>
    ui("frame", {
      is: startLaterIs({ held, strong }),
      press: pressed ? "words" : undefined,
    });
  return (
    <Pressable
      {...pressTag(track, pressState(held, false))}
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: held }}
      disabled={held}
      onPress={onPress}
      style={[at(false).style, styles.place]}
    >
      {({ pressed }) => (
        <>
          {lead}
          <Text
            {...words}
            style={[
              words.style,
              styles.words,
              held && styles.counts,
              { color: colorsOf(at(pressed)).color },
            ]}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Its touch is taller than its words, which sit close under the button.
  place: { marginTop: -space[1], marginBottom: -space[1.5] },
  words: { textAlign: "center" },
  counts: { fontVariant: ["tabular-nums"] },
});
