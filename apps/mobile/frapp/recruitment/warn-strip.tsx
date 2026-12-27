import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";

/**
 * A strip on top of a page that asks for something, web's `warn-strip.tsx` on
 * the phone: a sign-up form that is shut, a council form left half done.
 */
export function WarnStrip({
  symbol,
  lead,
  action,
  testID,
}: {
  symbol: SymbolName;
  lead: string;
  /** The one button that answers it, for a role that may. */
  action?: ReactNode;
  testID?: string;
}) {
  return (
    <View style={styles.strip} testID={testID}>
      <Symbol name={symbol} tint={color.warn} />
      <View style={styles.words}>
        <Text style={styles.lead}>{lead}</Text>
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
});
