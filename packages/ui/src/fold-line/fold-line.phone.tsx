import { size as sizes } from "@repo/theme/phone";
import { Pressable, Text } from "react-native";
import { colorsOf, phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { useGuardedBySwipe } from "../swipe-claim/swipe-claim.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { foldLineLook } from "./fold-line.look";
import { foldSymbol, type FoldLineProps } from "./fold-line.model";

const ui = phoneLook(foldLineLook);
const REACH = {
  base: touchReach(sizes.control),
  small: touchReach(sizes.navRowDense),
};

/** A quiet line that shows or hides rows: Show 3 more, 2 reminders set. */
export function FoldLine({
  label,
  track,
  open,
  symbol = foldSymbol(open),
  small,
  onPress,
}: FoldLineProps) {
  const press = useGuardedBySwipe(onPress) ?? undefined;
  const size = small ? "small" : undefined;
  const at = (pressed: boolean) =>
    ui("frame", { size, press: pressed ? "fill" : undefined });
  const rest = at(false);
  const ink = colorsOf(rest).color;
  const words = ui("words", { size });
  return (
    <Pressable
      {...pressTag(track)}
      testID={rest.testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: open }}
      hitSlop={REACH[size ?? "base"]}
      onPress={press}
      style={({ pressed }) => at(pressed).style}
    >
      <Symbol name={symbol} size="small" tint={ink} />
      <Text {...words} style={[words.style, { color: ink }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}
