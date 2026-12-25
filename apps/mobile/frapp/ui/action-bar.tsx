import { Children, type ReactNode } from "react";
import {
  type GestureResponderEvent,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Button } from "./button";
import { Glass } from "./glass";
import { useFloatingBarBottom } from "./glass-tab-bar";
import type { SymbolName } from "./symbol";

/** A commit: the one main action of a screen, or of a sheet's foot. */
export type MainAction = {
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
  onPress: (event: GestureResponderEvent) => void;
  symbol?: SymbolName;
  /** Why it can't be done yet; the button is greyed and a press says so. */
  unmet?: string | null;
  pending?: boolean;
};

type ActionBarProps = {
  /** The screen's one main action: the commit. */
  main: MainAction;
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
 * (R3Phones). One labelled main button with its options right beside it,
 * never a full-width button at the foot of the page (Paul,
 * 2026-11-20). It sits where the tab bar sits, on a screen that has none.
 *
 * The glass hugs what it holds and sits in the middle, every control close
 * together, as the task bar Paul liked did (Paul, 2026-12-14, #7947): a
 * screen-wide bar with its buttons pinned to opposite edges read as two
 * stray buttons. A pause is a round icon option, the commit stays a pill.
 */
export function ActionBar({ main, summary, options }: ActionBarProps) {
  return (
    <FloatingBar>
      {summary ? <BarSummary {...summary} /> : null}
      {Children.toArray(options).length > 0 ? (
        <View style={styles.options}>{options}</View>
      ) : null}
      <Button variant="main" {...main} />
    </FloatingBar>
  );
}

/**
 * The floating glass capsule itself, docked at the screen's foot: the
 * action bar's, and the recorder's while a meeting is recorded
 * (`minutes/recorder-bar.tsx`, #8045), so the two are one shape in one
 * place. `tone="warn"` edges it in the warning colour, for a bar that says
 * something is wrong.
 */
export function FloatingBar({
  tone,
  label,
  children,
}: {
  tone?: "warn";
  /** What the bar is, for a screen reader, when its controls don't say. */
  label?: string;
  children: ReactNode;
}) {
  const bottom = useFloatingBarBottom();
  return (
    <View pointerEvents="box-none" style={[styles.dock, { bottom }]}>
      <View
        style={styles.bar}
        accessibilityRole="toolbar"
        accessibilityLabel={label}
      >
        {/* The glass is its own clipped layer, so the greyed button's reason
            can rise above the bar. */}
        <Glass style={styles.glass} />
        {tone === "warn" ? (
          <View pointerEvents="none" style={[styles.glass, styles.warn]} />
        ) : null}
        {children}
      </View>
    </View>
  );
}

/** A fact in a floating bar: a bold line, and a quiet one under it. */
function BarSummary({ title, meta }: { title: string; meta?: string }) {
  return (
    <View style={styles.summary}>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      {meta ? (
        <Text style={styles.meta} numberOfLines={1}>
          {meta}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: "absolute",
    left: size.screenInset,
    right: size.screenInset,
    alignItems: "center",
  },
  bar: {
    maxWidth: "100%",
    height: size.floatingBar,
    borderRadius: radius.full,
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    paddingHorizontal: space[1.5],
  },
  glass: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.full,
  },
  warn: { borderWidth: 1, borderColor: color.warnEdge },
  summary: { flexShrink: 1, paddingLeft: space[3], paddingRight: space[1] },
  title: { ...text("body", "semibold"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  options: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
});
