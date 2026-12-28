import { size, space } from "@repo/theme/phone";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colorsOf, phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { doneLinkLook } from "./done-link.look";
import type { DoneLinkProps } from "./done-link.model";

const ui = phoneLook(doneLinkLook);
const by = "touch";
const at = (pressed: boolean) =>
  ui("frame", { by, press: pressed ? "fill" : undefined });
const check = ui("check");
const REACH = touchReach(size.control);

/** What was done with a thing, and the way to where it went. */
export function DoneLink({
  label,
  onPress,
}: DoneLinkProps & { onPress: () => void }) {
  return (
    <Pressable
      {...pressTag(label)}
      testID={at(false).testID}
      accessibilityRole="link"
      accessibilityLabel={label}
      hitSlop={REACH}
      onPress={onPress}
      style={({ pressed }) => [at(pressed).style, styles.place]}
    >
      <View {...check}>
        <Symbol name="check" size="small" tint={colorsOf(check).color} />
      </View>
      <Text {...ui("words", { by })}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Its press has room round the words, which stand at the card's inset.
  place: { marginLeft: -space[2] },
});
