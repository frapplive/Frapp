import { unreadJumpLabel } from "@repo/hooks/unread-jump";
import { size } from "@repo/theme/phone";
import { Pressable, Text } from "react-native";
import { colorsOf, phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { unreadPillLook } from "./unread-pill.look";
import {
  UNREAD_PILL_PRESS,
  unreadPillDrawn,
  type UnreadPillProps,
} from "./unread-pill.model";

const ui = phoneLook(unreadPillLook);
const REACH = touchReach(size.controlSmall);

/** Goes to the nearest unread row that way. Its list places it. */
export function UnreadPill({
  side,
  onPress,
}: UnreadPillProps & { onPress: () => void }) {
  const { symbol, words } = unreadPillDrawn(side);
  const at = (pressed: boolean) =>
    ui("pill", { press: pressed ? "fill" : undefined });
  return (
    <Pressable
      {...pressTag(UNREAD_PILL_PRESS)}
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={unreadJumpLabel(side)}
      hitSlop={REACH}
      onPress={onPress}
      style={({ pressed }) => at(pressed).style}
    >
      <Symbol name={symbol} size="small" tint={colorsOf(at(false)).color} />
      <Text {...ui("words")}>{words}</Text>
    </Pressable>
  );
}
