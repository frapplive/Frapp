import { Pressable, StyleSheet, Text, View } from "react-native";
import { selectionHaptic } from "@/lib/haptics";
import { color, radius, size, space, text } from "../theme";
import { pressTag } from "./press-name";
import { touchReach } from "./touch";

/** `row` is 32 tall, under a name in a list; `stage` is what a screen is for. */
type AnswerPillsSize = "row" | "stage";

const ROW_REACH = touchReach(size.controlSmall);

/** One answer's room on a stage: three and their gaps fill a narrow phone. */
const STAGE_WIDTH = 2 * size.touch + space[3];
/** A touch target and a step more, for a press made in a hurry. */
const STAGE_HEIGHT = size.touch + space[2];

/**
 * A question's answers as separate pills, the one picked in white: a vote's
 * Yes, No and Abstain (#7674).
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
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.pills, stage && styles.pillsStage]}
    >
      {options.map(({ answer, label: words, picked }) => (
        <Pressable
          key={answer}
          {...pressTag(track)}
          accessibilityRole="radio"
          accessibilityLabel={words}
          accessibilityState={{ checked: picked }}
          hitSlop={stage ? undefined : ROW_REACH}
          onPress={() => {
            if (picked) return;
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
          <Text
            numberOfLines={1}
            style={[
              stage ? styles.labelStage : styles.label,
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
  pillsStage: { justifyContent: "center", gap: space[2.5] },
  // At least its height, never fixed: the words grow with the text size.
  pill: {
    minHeight: size.controlSmall,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: space[3],
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: color.lineStrong,
  },
  pillStage: { minHeight: STAGE_HEIGHT, minWidth: STAGE_WIDTH },
  pressed: { backgroundColor: color.fillActive },
  picked: {
    backgroundColor: color.mainButton,
    borderColor: color.mainButton,
  },
  label: { ...text("label", "semibold"), color: color.text },
  labelStage: { ...text("title"), color: color.text },
  labelPicked: { color: color.onMainButton },
});
