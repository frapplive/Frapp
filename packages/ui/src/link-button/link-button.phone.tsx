import { space, text } from "@repo/theme/phone";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { holdHoverWord, useHoverWord } from "../hover-word/hover-word.phone";
import { chapterLook, colorsOf } from "../look/phone";
import { pressState, pressTag } from "../press-name/press-name.phone";
import { useGuardedBySwipe } from "../swipe-claim/swipe-claim.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { linkButtonLook } from "./link-button.look";
import { linkPicks, type LinkButtonProps as Said } from "./link-button.model";

const useLook = chapterLook(linkButtonLook);

/**
 * A line of words, 20 or 19 points tall. A touch answers across 44 up and
 * down, and a little to each side, for a link of one short word ("Done").
 */
const reachOf = (role: "label" | "meta") =>
  touchReach(text(role).lineHeight ?? 0, { sideways: space[3] });
const REACH = { label: reachOf("label"), meta: reachOf("meta") } as const;

export function LinkButton(
  props: Said & {
    onPress: () => void;
    /** What a press does, for a screen reader, where the label doesn't say. */
    hint?: string;
  },
) {
  const {
    label,
    symbol,
    size = "label",
    opens = false,
    underlined = false,
    disabled = false,
    pending = false,
    unmet = null,
    track = label,
    onPress,
    hint,
  } = props;
  const ui = useLook();
  const { anchor, show: say, node: reason } = useHoverWord();
  holdHoverWord(unmet);
  const { off, rest, live } = linkPicks(props);
  const at = (pressed: boolean) =>
    ui("frame", { ...rest, press: pressed ? live.press : undefined });
  const frame = at(false);
  const words = ui("label", { size: size === "meta" ? size : undefined });
  const { color: ink } = colorsOf(frame);
  // Inside a screen-wide swipe, a slide that starts on the link is the
  // swipe's, never a press (`swipe-claim`).
  const press =
    useGuardedBySwipe(unmet === null ? onPress : () => say(unmet)) ?? undefined;
  return (
    // As `Button`'s: the reason is placed beside this view, and `collapsable`
    // keeps it measurable on Android.
    <View ref={anchor} collapsable={false}>
      <Pressable
        {...pressTag(track, pressState(off && !pending, pending))}
        testID={frame.testID}
        accessibilityRole="link"
        accessibilityLabel={label}
        accessibilityHint={unmet ?? hint}
        accessibilityState={{ disabled: off, busy: pending }}
        disabled={disabled || pending}
        hitSlop={REACH[size]}
        onPress={press}
        style={({ pressed }) => at(pressed).style}
      >
        {symbol ? <Symbol name={symbol} size="small" tint={ink} /> : null}
        <Text
          {...words}
          style={[words.style, { color: ink }, underlined && styles.underlined]}
          // In a sentence it goes on as the sentence does.
          numberOfLines={underlined ? undefined : 1}
        >
          {label}
        </Text>
        {opens ? <Symbol name="open" size="small" tint={ink} /> : null}
      </Pressable>
      {unmet === null ? null : reason}
    </View>
  );
}

// React Native draws a line under words, never under the box they are in.
const styles = StyleSheet.create({
  underlined: { textDecorationLine: "underline" },
});
