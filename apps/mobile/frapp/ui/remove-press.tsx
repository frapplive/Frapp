import type { ReactNode } from "react";
import { Pressable, StyleSheet } from "react-native";
import { opacity, size, space } from "@repo/theme/phone";
import { pressTag } from "@repo/ui/phone/press-name";
import { touchReach } from "@repo/ui/phone/touch";

/** The press that takes a line off, around the cross it is drawn with. */
export function RemovePress({
  track,
  label,
  onPress,
  children,
}: {
  track: string;
  label: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      {...pressTag(track)}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={REACH}
      onPress={onPress}
      style={({ pressed }) => [styles.cross, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

/** The cross is a small thing, and a touch on it answers across 44. */
const REACH = touchReach(size.controlSmall);

const styles = StyleSheet.create({
  cross: {
    width: size.controlSmall,
    height: size.controlSmall,
    marginRight: -space[1.5],
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: opacity.pressed },
});
