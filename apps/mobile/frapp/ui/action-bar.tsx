import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, radius, size, space, text } from "../theme";
import { Button } from "./button";
import { Glass } from "./glass";
import type { SymbolName } from "./symbol";

type ActionBarProps = {
  /** The screen's one main action: the commit (principle 13). */
  main: {
    label: string;
    onPress: () => void;
    symbol?: SymbolName;
    /** Why it can't be done yet; the button is greyed and a press says so. */
    unmet?: string | null;
    pending?: boolean;
  };
  /** A fact beside the commit: "38 of 50 here", "Until 7:48 PM". */
  summary?: { title: string; meta?: string };
  /**
   * The options that go with the commit, at the bar's leading edge: quiet
   * buttons ("More time", "Send back") or plain icon buttons.
   */
  options?: ReactNode;
};

/**
 * The phone's floating glass action bar: where a screen's commit lives
 * (R3Phones). One labelled main button, with its options embedded beside it,
 * never a full-width button at the foot of the page (principle 12; Paul,
 * 2026-11-20). It sits where the tab bar sits, on a screen that has none.
 */
export function ActionBar({ main, summary, options }: ActionBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[styles.bar, { bottom: Math.max(insets.bottom, size.screenPad) }]}
    >
      {/* The glass is its own clipped layer, so the greyed button's reason
          can rise above the bar. */}
      <Glass style={styles.glass} />
      {summary ? (
        <View style={styles.summary}>
          <Text style={styles.title} numberOfLines={1}>
            {summary.title}
          </Text>
          {summary.meta ? (
            <Text style={styles.meta} numberOfLines={1}>
              {summary.meta}
            </Text>
          ) : null}
        </View>
      ) : null}
      {options ? <View style={styles.options}>{options}</View> : null}
      <View style={styles.fill} />
      <Button kind="main" {...main} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: size.screenInset,
    right: size.screenInset,
    height: size.floatingBar,
    borderRadius: radius.full,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    paddingHorizontal: space[2],
  },
  glass: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.full,
  },
  summary: { flexShrink: 1, paddingLeft: space[3.5] },
  title: { ...text("body", "semibold"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  options: { flexDirection: "row", alignItems: "center", gap: space[2] },
  fill: { flex: 1 },
});
