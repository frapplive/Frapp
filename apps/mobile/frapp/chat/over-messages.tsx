import { useEffect, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { size, space } from "@repo/theme/phone";
import { useConversationRoom } from "./screen-channel";

/** How far under the name what floats over the messages stands. */
export const OVER_TOP = space[2];

/**
 * Where a notice floats over the top of the messages, under the name, so
 * nothing moves as it comes and goes. Its words are said to a screen reader
 * once, by hand, since iOS has no live region.
 */
export function OverMessages({
  said,
  onHeight,
  children,
}: {
  /** What is said as it comes, `null` while there is nothing. */
  said: string | null;
  /** Told how much of the messages' top it takes, the gap over it included. */
  onHeight?: (height: number) => void;
  children: ReactNode;
}) {
  const { top } = useConversationRoom();
  useEffect(() => {
    if (said) AccessibilityInfo.announceForAccessibility(said);
  }, [said]);
  if (!said) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[overMessages.place, { top: top + OVER_TOP }]}
      onLayout={({ nativeEvent }) =>
        onHeight?.(OVER_TOP + nativeEvent.layout.height)
      }
    >
      {children}
    </View>
  );
}

export const overMessages = StyleSheet.create({
  place: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    paddingHorizontal: size.screenInset,
    zIndex: 1,
  },
});
