import { Pressable, StyleSheet, Text, View } from "react-native";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { pressTag } from "@repo/ui/phone/press-name";

/** A few answers over the house, each a press: the one picked is in white. */
export function Picks<T extends string>({
  options,
  picked,
  onPick,
  inForm = false,
  label,
  track,
}: {
  options: readonly { value: T; label: string }[];
  picked: T | null;
  onPick: (value: T) => void;
  /** Under a form's fields: from the left, as they start, and closer. */
  inForm?: boolean;
  /** What is being asked, for a screen reader. */
  label?: string;
  /** What every press is recorded as, where its words aren't fixed. */
  track?: string;
}) {
  return (
    <View
      accessibilityLabel={label}
      style={[styles.picks, inForm && styles.inForm]}
    >
      {options.map(({ value, label: words }) => {
        const on = picked === value;
        return (
          <Pressable
            key={value}
            {...pressTag(track ?? words)}
            accessibilityRole="button"
            accessibilityLabel={words}
            accessibilityState={{ selected: on }}
            onPress={() => onPick(value)}
            style={({ pressed }) => [
              styles.pick,
              inForm && styles.pickInForm,
              (pressed || on) && styles.on,
            ]}
          >
            {({ pressed }) => (
              <Text style={[styles.words, (pressed || on) && styles.wordsOn]}>
                {words}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  picks: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space[2],
  },
  inForm: { justifyContent: "flex-start", gap: space[1.5] },
  pick: {
    minHeight: size.touch,
    justifyContent: "center",
    paddingHorizontal: space[4],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: color.controlEdge,
    backgroundColor: color.onHouseButton,
  },
  pickInForm: { paddingHorizontal: space[3] },
  on: { borderColor: color.mainButton, backgroundColor: color.mainButton },
  words: { ...text("label", "semibold"), color: color.text },
  wordsOn: { color: color.onMainButton },
});
