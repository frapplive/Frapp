import { View } from "react-native";
import { Glyph } from "../glyph/glyph.phone";
import { phoneLook } from "../look/phone";
import { choiceMarkLook } from "./choice-mark.look";
import { choiceMarkPicks, type ChoiceMarkProps } from "./choice-mark.model";

const ui = phoneLook(choiceMarkLook);

/** The mark before a choice. The row it is in takes the press, and says it. */
export function ChoiceMark(props: ChoiceMarkProps) {
  return (
    <View {...ui("frame", choiceMarkPicks(props))}>
      {props.checked ? <Glyph name="check" tone="ink" size="small" /> : null}
    </View>
  );
}
