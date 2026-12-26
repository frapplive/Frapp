import type { ReactNode } from "react";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";
import { color, size, space, text } from "@repo/theme/phone";

/**
 * One label and its answer, a third and two thirds of the row, as web's
 * `fact.tsx` draws it: the rows of a channel's Details, a category's Who can
 * see and post, and New channel's lists (#7899). One home, so they can't
 * drift.
 */
export function Fact({
  label,
  value,
  spoken,
  center = false,
  stacked = false,
  children,
}: {
  label: string;
  /** The answer in words. */
  value?: string;
  /** What a screen reader hears for `children` that only read. */
  spoken?: string;
  /** A control answers it: centred on the row, not on the label's line. */
  center?: boolean;
  /** The answer goes under the label, with the whole row to itself. */
  stacked?: boolean;
  children?: ReactNode;
}) {
  const row: ViewStyle[] = [styles.fact];
  if (center) row.push(styles.factCenter);
  if (stacked) row.push(styles.factStacked);
  const said = value ?? spoken;
  return (
    <View
      accessible={said !== undefined}
      accessibilityLabel={said !== undefined ? `${label}, ${said}` : undefined}
      style={row}
    >
      <Text style={[styles.factLabel, stacked && styles.labelOver]}>
        {label}
      </Text>
      <View style={[styles.factAnswer, stacked && styles.answerUnder]}>
        {value !== undefined ? (
          <Text style={styles.factValue}>{value}</Text>
        ) : (
          children
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fact: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    minHeight: size.rowCompact,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[2.5],
  },
  factCenter: { alignItems: "center" },
  factStacked: { flexDirection: "column", alignItems: "stretch", gap: 0 },
  labelOver: { width: "auto" },
  answerUnder: { flex: 0 },
  // A third of the row, as web's fact rows give the label.
  factLabel: {
    width: "33%",
    ...text("meta"),
    color: color.textMuted,
    paddingTop: space[1],
  },
  factAnswer: { flex: 1, flexDirection: "row" },
  factValue: { flex: 1, ...text("label"), color: color.text },
});
