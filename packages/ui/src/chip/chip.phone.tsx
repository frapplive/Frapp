import { color, size, space } from "@repo/theme/phone";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { chapterLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { chipLook } from "./chip.look";
import {
  chipPicks,
  type ChipProps,
  chipSays,
  chipTint,
  removeTrack,
} from "./chip.model";

const useLook = chapterLook(chipLook);

/**
 * A touch answers across 44. A chip that toggles keeps a sideways reach, for
 * one short word ("All").
 */
const TOGGLE_REACH = touchReach(size.controlSmall, { sideways: space[2] });
const REMOVE_REACH = touchReach(size.icon, { width: size.icon });

export function Chip(props: ChipProps) {
  const ui = useLook();
  const { about, label, count, lead, onPress, pressed, offer, track } = props;
  const { presses, control, frame, live } = chipPicks(props);
  const paint = chipTint(props);
  const hand = control ? "finger" : undefined;
  const role = control ? "label" : "meta";
  const words = ui("label", { hand, tone: frame.tone });
  const said = (
    <>
      {lead}
      {about ? <Text {...ui("about", { hand })}>{about}</Text> : null}
      <Text
        {...words}
        // The real characters, where an emoji in it is drawn as an image.
        accessibilityLabel={label}
        numberOfLines={1}
        style={[words.style, paint?.words]}
      >
        {emojiText(label, role)}
      </Text>
      {typeof count === "number" ? (
        <Text {...ui("count", { hand })}>{count}</Text>
      ) : null}
    </>
  );
  if (onPress && presses) {
    const at = (down: boolean) =>
      ui("frame", {
        ...frame,
        hand,
        press: down ? live.press : undefined,
      });
    return (
      <Pressable
        {...pressTag(track)}
        testID={at(false).testID}
        accessibilityRole="button"
        accessibilityLabel={chipSays(props)}
        accessibilityState={{ selected: pressed }}
        hitSlop={TOGGLE_REACH}
        onPress={onPress}
        style={({ pressed: down }) => [at(down).style, styles.stands]}
      >
        {said}
        {offer ? <Text {...ui("offer", { hand })}>{offer}</Text> : null}
      </Pressable>
    );
  }
  const { onRemove, removeLabel } = props;
  const box = ui("frame", { ...frame, hand });
  return (
    <View
      {...box}
      style={[box.style, styles.stands, onRemove && styles.gives, paint?.edge]}
    >
      {said}
      {onRemove ? (
        <Pressable
          {...pressTag(removeTrack(track))}
          accessibilityRole="button"
          accessibilityLabel={removeLabel}
          hitSlop={REMOVE_REACH}
          onPress={onRemove}
          testID={ui("remove").testID}
          style={({ pressed: down }) =>
            ui("remove", { press: down ? live.press : undefined }).style
          }
        >
          <Symbol name="close" size="small" tint={color.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // As wide as its words in a column, and never wider than what holds it.
  stands: { alignSelf: "flex-start", maxWidth: "100%" },
  // A long picked value (a task's whole title) is cut to its line, so its
  // cross stays in reach (#7997).
  gives: { flexShrink: 1 },
});
