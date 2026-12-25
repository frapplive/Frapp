import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Symbol, type SymbolName } from "../ui/symbol";

/**
 * A strip on top of a prospect's thread that asks for something, web's
 * `warn-strip.tsx` on the phone: a follow-up that is due, or someone else
 * who may be them. The quiet strip that only says they are closed is
 * `closed-strip.tsx`'s.
 */
export function WarnStrip({
  symbol,
  lead,
  note,
  action,
  testID,
}: {
  symbol: SymbolName;
  lead: string;
  /** A second line, quieter: what to do, or who the other one is. */
  note?: string | null;
  /** The one button that answers it, for a role that may. */
  action?: ReactNode;
  testID?: string;
}) {
  return (
    <View style={styles.strip} testID={testID}>
      <Symbol name={symbol} tint={color.warn} />
      <View style={styles.words}>
        <Text style={styles.lead}>{lead}</Text>
        {note ? <Text style={styles.note}>{note}</Text> : null}
      </View>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.warnEdge,
    backgroundColor: color.warnWash,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[2.5],
  },
  words: { flex: 1, minWidth: 0 },
  lead: { ...text("label", "semibold"), color: color.text },
  note: { ...text("meta"), color: color.textMuted },
});
