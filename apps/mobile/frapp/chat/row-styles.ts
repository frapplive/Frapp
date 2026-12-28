import { StyleSheet } from "react-native";
import { color, size, space } from "@repo/theme/phone";

/** What a message's row and its parts draw alike, whichever file draws it. */
export const rowStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: space[2.5],
    paddingHorizontal: size.screenInset,
    paddingVertical: space[0.5],
  },
  // Web's lit row (`fr:bg-fill-active`).
  lit: { backgroundColor: color.fillActive },
  /** The face's gutter. */
  lead: { width: size.face },
});
