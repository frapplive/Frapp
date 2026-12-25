import { StyleSheet } from "react-native";
import { color, size, space, text } from "@repo/theme/phone";
import { CONVERSATION_QUIET_INK } from "../ui/on-wash";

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
  held: { backgroundColor: color.held },
  /** The face's gutter. */
  lead: { width: size.face },
  /** A time, Edited or Pinned: small and quiet. */
  small: { ...text("small"), color: CONVERSATION_QUIET_INK },
  /** A chip or a thread's summary under a finger. */
  down: { backgroundColor: color.fillActive },
});
