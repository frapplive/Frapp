import { View } from "react-native";
import { Button } from "../button/button.phone";
import { selectionHaptic } from "../haptics/haptics.phone";
import { phoneLook } from "../look/phone";
import { answerPillsLook } from "./answer-pills.look";
import {
  answerButton,
  type AnswerPillsProps,
  pillPicks,
} from "./answer-pills.model";

const ui = phoneLook(answerPillsLook);

/**
 * A question's answers as separate buttons, the one given in white: a vote's
 * Yes, No and Abstain (#7674). Any of them can be pressed again to change it.
 *
 * Every one records its press under the same `track`, never its answer, so
 * nothing that leaves the app tells a secret vote's answers apart. And each
 * is a button of its own, so moving between them with a key answers nothing.
 * Both are what set it apart from `Choice`.
 */
export function AnswerPills<T extends string>({
  options,
  onPick,
  label,
  track,
  size = "row",
}: AnswerPillsProps<T>) {
  const picks = pillPicks(size);
  return (
    <View {...ui("pills", picks)} accessibilityLabel={label}>
      {options.map((option) => (
        <View key={option.answer} {...ui("one", picks)}>
          <Button
            {...answerButton(size, option)}
            track={track}
            onPress={() => {
              if (option.picked && size !== "stage") return;
              // Going on with the one given is a main button's own press.
              if (!option.picked) selectionHaptic();
              onPick(option.answer);
            }}
          />
        </View>
      ))}
    </View>
  );
}
