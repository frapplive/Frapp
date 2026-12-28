import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { size } from "@repo/theme/phone";
import { BAR_EDGE, OnBarProvider } from "../stands-on/stands-on.phone";

/**
 * The row that stands where the bar did, at the foot of what grew out of it
 * (`BarGrown`): the same height, margin and round buttons, so nothing jumps
 * under the thumb. Every `Button` in it is one of the bar's.
 */
export function BarRow({
  share = false,
  children,
  testID,
}: {
  share?: boolean;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <OnBarProvider value={share ? "share" : "own"}>
      <View style={[styles.row, share && styles.share]} testID={testID}>
        {children}
      </View>
    </OnBarProvider>
  );
}

const styles = StyleSheet.create({
  row: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: BAR_EDGE,
    minHeight: size.barRow,
    padding: BAR_EDGE,
  },
  // Three long answers, or two at the largest text, take a second row.
  share: { flexWrap: "wrap" },
});
