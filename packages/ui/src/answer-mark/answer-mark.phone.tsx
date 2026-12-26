import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { answerMarkLook } from "./answer-mark.look";
import {
  ANSWER_MARK_VIEW,
  ANSWER_MARKS,
  answerMarkLine,
  type AnswerMarkProps,
} from "./answer-mark.model";

const ui = phoneLook(answerMarkLook);

/** One answer. What a press does, and its name, are the caller's. */
export function AnswerMark({ answer, held, off }: AnswerMarkProps) {
  const picks = {
    held: held ? answer : undefined,
    state: off ? "off" : undefined,
  } as const;
  return (
    <View {...ui("round", picks)}>
      <View {...ui("glyph")}>
        <Svg viewBox={ANSWER_MARK_VIEW} width="100%" height="100%">
          <Path
            d={ANSWER_MARKS[answer]}
            fill="none"
            strokeWidth={answerMarkLine(held)}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...ui("line", { held: picks.held })}
          />
        </Svg>
      </View>
    </View>
  );
}
