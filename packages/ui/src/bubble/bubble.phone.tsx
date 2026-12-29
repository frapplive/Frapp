import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { chapterLook } from "../look/phone";
import { bubbleLook } from "./bubble.look";
import { bubblePicks, type BubbleProps } from "./bubble.model";

const useLook = chapterLook(bubbleLook);

/** What a message says, in a bubble. */
export function Bubble({
  children,
  ...props
}: BubbleProps & { children: ReactNode }) {
  const frame = useLook()("frame", bubblePicks(props));
  return (
    <View {...frame} style={[frame.style, styles.measure]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ measure: { maxWidth: "80%" } });
