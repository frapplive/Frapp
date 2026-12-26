import { Pressable, StyleSheet, Text, View } from "react-native";
import { selectionHaptic } from "@/lib/haptics";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { pressTag } from "./press-name";
import { touchReach } from "./touch";

/**
 * `row` is 32 tall, under a name in a list; `stage` is 44, what a screen is
 * for; `reply` is 44 too, to a question Frapp asks in a conversation.
 */
type AnswerPillsSize = "row" | "stage" | "reply";

const ROW_REACH = touchReach(size.controlSmall);

/** One answer's room on a stage: three and their gaps fill a narrow phone. */
const STAGE_WIDTH = 2 * size.touch + space[3];

/**
 * A question's answers as separate pills, each a quiet button until it is the
 * one picked, in white: a vote's Yes, No and Abstain (#7674).
 *
 * Every pill records its press under the same `track`, never its answer, so
 * nothing that leaves the phone tells a secret vote's answers apart. That is
 * what sets it apart from `Choice`, which records the value picked.
 */
export function AnswerPills<T extends string>({
  options,
  onPick,
  label,
  track,
  size: step = "row",
}: {
  options: readonly { answer: T; label: string; picked: boolean }[];
  onPick: (answer: T) => void;
  /** What is being answered, for a screen reader. */
  label: string;
  /** The one name every pill's press is recorded under. */
  track: string;
  size?: AnswerPillsSize;
}) {
  const stage = step === "stage";
  const small = step === "row";
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[
        styles.pills,
        !small && styles.pillsLarge,
        stage && styles.pillsStage,
      ]}
    >
      {options.map(({ answer, label: words, picked }) => (
        <Pressable
          key={answer}
          {...pressTag(track)}
          accessibilityRole="radio"
          accessibilityLabel={words}
          accessibilityState={{ checked: picked }}
          hitSlop={small ? ROW_REACH : undefined}
          onPress={() => {
            if (picked) return;
            selectionHaptic();
            onPick(answer);
          }}
          style={({ pressed }) => [
            styles.pill,
            !small && styles.pillLarge,
            stage && styles.pillStage,
            pressed && !picked && styles.pressed,
            picked && styles.picked,
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              small ? styles.label : styles.labelLarge,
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
  pills: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  pillsLarge: { gap: space[2.5] },
  pillsStage: { justifyContent: "center" },
  // At least its height, never fixed: the words grow with the text size.
  pill: {
    minHeight: size.controlSmall,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: space[3],
    borderRadius: radius.button,
    backgroundColor: color.fillControl,
  },
  pillLarge: { minHeight: size.controlLarge, paddingHorizontal: space[4] },
  pillStage: { minWidth: STAGE_WIDTH },
  pressed: { backgroundColor: color.fillControlPressed },
  picked: { backgroundColor: color.mainButton },
  label: { ...text("label", "bold"), color: color.text },
  labelLarge: { ...text("body", "bold"), color: color.text },
  labelPicked: { color: color.onMainButton },
});
