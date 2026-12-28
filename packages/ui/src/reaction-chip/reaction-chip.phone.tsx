import { color, size, space } from "@repo/theme/phone";
import { Children } from "react";
import {
  type AccessibilityProps,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Emoji } from "../emoji/emoji.phone";
import { chapterLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { reactionChipLook } from "./reaction-chip.look";
import {
  chipLive,
  hasPicture,
  type ReactionChipProps,
  type ReactionRowProps,
} from "./reaction-chip.model";

const useLook = chapterLook(reactionChipLook);

/**
 * A chip is drawn 26 tall; a touch answers across 44, and a little to each
 * side so neighbors don't steal each other's taps.
 */
const CHIP_REACH = touchReach(size.chip, { sideways: space[0.5] });
const ADD_REACH = touchReach(size.chip, { width: size.control });

/** The reactions under a message (R6Chat), in a line that wraps. */
export function ReactionRow({
  overlap = false,
  own = false,
  children,
}: ReactionRowProps) {
  const ui = useLook();
  const row = ui("row", {
    at: overlap ? "bubble" : "under",
    side: own ? "own" : undefined,
  });
  return (
    <View {...row} style={[row.style, overlap && styles.over]}>
      {overlap
        ? Children.toArray(children).map((chip, at) => (
            <View key={at} {...ui("base")}>
              {chip}
            </View>
          ))
        : children}
    </View>
  );
}

/**
 * One emoji and how many reacted with it: a tap adds yours or takes it back,
 * a long press shows who.
 */
export function ReactionChip({
  onPress,
  onLongPress,
  accessibilityActions,
  onAccessibilityAction,
  ...chip
}: ReactionChipProps & {
  onPress: () => void;
  /**
   * Shows who reacted. Open to anyone who can see the chip, so one that can't
   * be toggled (a read-only channel, #6627) still takes it.
   */
  onLongPress?: () => void;
} & Pick<
    AccessibilityProps,
    "accessibilityActions" | "onAccessibilityAction"
  >) {
  const ui = useLook();
  const { label, enabled } = chip;
  const mine = chip.mine ? "yes" : undefined;
  const at = (pressed: boolean) =>
    ui("chip", { mine, press: pressed ? chipLive(chip) : undefined });
  return (
    <Pressable
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: chip.mine, disabled: !enabled }}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
      disabled={!enabled && !onLongPress}
      hitSlop={CHIP_REACH}
      onPress={enabled ? onPress : undefined}
      onLongPress={onLongPress}
      style={({ pressed }) => at(pressed).style}
    >
      <Says {...chip} />
    </Pressable>
  );
}

/**
 * A total that came over from another app, which kept no names: nothing to
 * press.
 */
export function ReactionTotal(
  chip: Omit<ReactionChipProps, "mine" | "enabled">,
) {
  const ui = useLook();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={chip.label}
      {...ui("chip")}
    >
      <Says {...chip} mine={false} />
    </View>
  );
}

function Says({
  emoji,
  count,
  mine,
}: Pick<ReactionChipProps, "emoji" | "count" | "mine">) {
  const says = useLook()("says", { mine: mine ? "yes" : undefined });
  return (
    <>
      <Text {...says} numberOfLines={1}>
        {hasPicture(emoji) ? <Emoji emoji={emoji} role="meta" /> : emoji}
      </Text>
      <Text {...says} numberOfLines={1} style={[says.style, styles.count]}>
        {count}
      </Text>
    </>
  );
}

/** The last of the row, which adds another. */
export function ReactionAdd({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const ui = useLook();
  const at = (pressed: boolean) =>
    ui("chip", { adds: "yes", press: pressed ? "fill" : undefined });
  return (
    <Pressable
      {...pressTag(label)}
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={ADD_REACH}
      onPress={onPress}
      style={({ pressed }) => at(pressed).style}
    >
      <Symbol name="react" size="small" tint={color.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  over: { marginTop: -space[2], maxWidth: "80%" },
  count: { fontVariant: ["tabular-nums"] },
});
