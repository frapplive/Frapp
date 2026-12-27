import { color, size } from "@repo/theme/phone";
import { StyleSheet, Text, View } from "react-native";
import { HoverWord } from "../hover-word/hover-word.phone";
import { phoneLook } from "../look/phone";
import { useOnPlate } from "../stands-on/stands-on";
import { Symbol } from "../symbol/symbol.phone";
import { LockMark } from "../word-mark/word-mark.phone";
import { usePageLocked } from "./locked-here";
import { lockedLook } from "./locked.look";
import {
  type LockedValueProps,
  type ViewOnlyProps,
  viewOnlySays,
} from "./locked.model";

export { LockedHere, useLock } from "./locked-here";

const ui = phoneLook(lockedLook);

/**
 * "View only" with the lock: a section header's `action`, for a part of a page
 * the viewer can read but not change.
 */
export function ViewOnly(props: ViewOnlyProps) {
  const { words, reason, name } = viewOnlySays(props);
  if (usePageLocked()) return null;
  const box = ui("viewOnly");
  return (
    <HoverWord
      word={reason}
      name={name}
      testID={box.testID}
      style={[box.style, styles.reached]}
    >
      <Symbol name="lock" size="small" tint={color.textFaint} />
      <Text {...ui("viewWords")} numberOfLines={1}>
        {words}
      </Text>
    </HoverWord>
  );
}

/** A value as a fact, in place of the control the viewer can't use. */
export function LockedValue({ children, why, tone }: LockedValueProps) {
  const side = useOnPlate() ?? undefined;
  const picks = { tone: tone === "body" ? tone : undefined, side } as const;
  const box = ui("value");
  return (
    <View {...box} style={[box.style, styles.gives]}>
      <Text {...ui("words", picks)} numberOfLines={1}>
        {children}
      </Text>
      <LockMark why={why} />
    </View>
  );
}

const styles = StyleSheet.create({
  // A hover word's reach is made up from this height.
  reached: { minHeight: size.statusButton },
  gives: { minWidth: 0 },
});
