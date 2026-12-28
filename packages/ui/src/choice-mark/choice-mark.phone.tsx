import { size } from "@repo/theme/phone";
import { Pressable, View } from "react-native";
import { Glyph } from "../glyph/glyph.phone";
import { phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { touchReach } from "../touch/touch.phone";
import { choiceMarkLook } from "./choice-mark.look";
import {
  choiceMarkPicks,
  type ChoiceMarkProps,
  type CircleButtonProps,
} from "./choice-mark.model";

const ui = phoneLook(choiceMarkLook);

/** The mark before a choice. The row it is in takes the press, and says it. */
export function ChoiceMark(props: ChoiceMarkProps) {
  return (
    <View {...ui("frame", choiceMarkPicks(props))}>
      {props.checked ? <Glyph name="check" tone="ink" size="small" /> : null}
    </View>
  );
}

/** Drawn 20, and answers a touch across 44. */
const CIRCLE_REACH = touchReach(size.icon, { width: size.icon });

/** The round mark as a press: Mark joined on the board's row. */
export function CircleButton({
  label,
  track,
  overdue,
  done = false,
  disabled = false,
  onPress,
}: CircleButtonProps) {
  return (
    <Pressable
      {...pressTag(track)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={CIRCLE_REACH}
      onPress={onPress}
    >
      <ChoiceMark shape="round" checked={done} late={overdue} />
    </Pressable>
  );
}
