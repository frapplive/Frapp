import { Pressable, StyleSheet, Text, View } from "react-native";
import { unreadJumpLabel } from "@repo/hooks/unread-jump";
import { UNREAD_JUMP_WORDS } from "@repo/validation";
import { color, elevation, radius, size, space, text } from "@repo/theme/phone";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * Chat home's pill while an unread channel is scrolled out of view that way
 * (#6045, #7872), web's `UnreadPill` on the phone: "Unread above" over the
 * list's top, "Unread below" over its foot, a tap scrolling to the nearest
 * one. The screen places it over the list (`Screen`'s `overlay`), so no row
 * under it moves.
 */
export function UnreadPill({
  side,
  onPress,
  offset,
}: {
  side: "above" | "below";
  onPress: () => void;
  /** From the list's edge: room for what floats there (the bar). */
  offset: number;
}) {
  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.band,
        side === "above" ? { top: offset } : { bottom: offset },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={unreadJumpLabel(side)}
        onPress={onPress}
        hitSlop={(size.touch - size.controlSmall) / 2}
        style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
      >
        <Symbol
          name={side === "above" ? "arrowUp" : "arrowDown"}
          size="small"
          tint={color.onMainButton}
        />
        <Text style={styles.words}>{UNREAD_JUMP_WORDS[side]}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 1,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    height: size.controlSmall,
    paddingHorizontal: space[3],
    borderRadius: radius.full,
    backgroundColor: color.mainButton,
    ...elevation("bar"),
  },
  pressed: { backgroundColor: color.mainButtonPressed },
  words: { ...text("small", "bold"), color: color.onMainButton },
});
