import { Pressable, StyleSheet, Text, View } from "react-native";
import { selectionHaptic } from "@repo/ui/phone/haptics";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { pressTag } from "@repo/ui/phone/press-name";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * `stage` is what a screen is for: the answers fill its width between them.
 * `reply` is 44, to a question Frapp asks in a conversation.
 */
type AnswerPillsSize = "stage" | "reply";

/**
 * A question's answers as separate pills, each a quiet button until it is the
 * one picked, in white: a vote's Yes, No and Abstain (#7674).
 *
 * Every pill records its press under the same `track`, never its answer, so
 * nothing that leaves the phone tells a secret vote's answers apart. That is
 * what sets it apart from `Choice`, which records the value picked. The one
 * already picked is pressed again to go on with it.
 */
export function AnswerPills<T extends string>({
  options,
  onPick,
  label,
  track,
  size: step,
}: {
  options: readonly { answer: T; label: string; picked: boolean }[];
  onPick: (answer: T) => void;
  /** What is being answered, for a screen reader. */
  label: string;
  /** The one name every pill's press is recorded under. */
  track: string;
  size: AnswerPillsSize;
}) {
  const stage = step === "stage";
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={styles.pills}
    >
      {options.map(({ answer, label: words, picked }) => (
        <Pressable
          key={answer}
          {...pressTag(track)}
          accessibilityRole="radio"
          accessibilityLabel={words}
          accessibilityState={{ checked: picked }}
          onPress={() => {
            if (picked && !stage) return;
            selectionHaptic();
            onPick(answer);
          }}
          style={({ pressed }) => [
            styles.pill,
            stage && styles.pillStage,
            pressed && !picked && styles.pressed,
            picked && styles.picked,
          ]}
        >
          {stage && picked ? (
            <Symbol name="check" size="small" tint={color.onMainButton} />
          ) : null}
          <Text
            numberOfLines={1}
            // A third of a small phone is narrower than "Abstain" and its check.
            adjustsFontSizeToFit
            style={[
              styles.label,
              stage && styles.labelStage,
              picked && styles.labelPicked,
            ]}
          >
            {words}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  pills: { flexDirection: "row", flexWrap: "wrap", gap: space[2.5] },
  // At least its height, never fixed: the words grow with the text size.
  pill: {
    minHeight: size.controlLarge,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: space[1],
    paddingHorizontal: space[4],
    borderRadius: radius.button,
    backgroundColor: color.fillControl,
  },
  // Each a third of the line, or half of it, whatever its word.
  pillStage: {
    flexGrow: 1,
    flexBasis: 0,
    minHeight: size.barRow,
    paddingHorizontal: space[2],
  },
  pressed: { backgroundColor: color.fillControlPressed },
  picked: { backgroundColor: color.mainButton },
  label: { ...text("body", "bold"), color: color.text },
  labelStage: text("title", "bold"),
  labelPicked: { color: color.onMainButton },
});
