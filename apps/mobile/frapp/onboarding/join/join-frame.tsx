import type { ReactNode } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { JOIN_WORDS } from "@repo/validation";
import { color, radius, size, space, text } from "../../theme";
import { Skeleton, SkeletonLine } from "../../ui/states";
import { Wash } from "../../ui/wash";
import { House } from "../house";

/**
 * What every join screen on the phone stands on (`M-Join`,
 * `N-InviteStates`): the ground and Frapp's wash, the words at the top, the
 * house in the middle, and the panel at the foot with the count and the ways
 * in. Web's `apps/web/frapp/onboarding/join/join-frame.tsx` at a phone's
 * width, piece for piece. Nothing of the app is around it: no tab bar, no
 * header. It scrolls, so a small phone or a large text size still reaches
 * every button.
 */
export function JoinFrame({
  label,
  heading,
  house,
  panel,
}: {
  /** What this screen is, for a screen reader. */
  label: string;
  /** The eyebrow, the title and the line under it. */
  heading: ReactNode;
  /** The house, drawn at the width the frame gives it. */
  house: (width: number) => ReactNode;
  /** The count and the buttons; null draws no panel. */
  panel: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const houseWidth = Math.max(0, width - size.screenInset * 2);
  return (
    <View style={styles.frame} accessibilityLabel={label}>
      <Wash />
      <ScrollView
        style={styles.fill}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + space[6],
            paddingBottom: insets.bottom + space[4],
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.heading}>{heading}</View>
        <View style={styles.house}>{house(houseWidth)}</View>
        {panel ? <View style={styles.panel}>{panel}</View> : null}
      </ScrollView>
    </View>
  );
}

/** The eyebrow, title and line every join screen opens with. */
export function JoinHeading({
  eyebrow,
  title,
  line,
  lead,
  gold = false,
}: {
  eyebrow: string;
  title: string;
  line?: string | null;
  /** The face or mark beside the line. */
  lead?: ReactNode;
  /** Frapp speaking, before it knows the chapter: the eyebrow is gold. */
  gold?: boolean;
}) {
  return (
    <>
      <Text style={[styles.eyebrow, gold && styles.gold]}>{eyebrow}</Text>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {line ? (
        <View style={styles.lineRow}>
          {lead}
          <Text style={styles.line} numberOfLines={1}>
            {line}
          </Text>
        </View>
      ) : null}
    </>
  );
}

/** A line in the panel: the count, a case's own sentence. */
export function PanelLine({
  children,
  tone = "muted",
}: {
  children: string;
  tone?: "muted" | "faint" | "bad" | "ok";
}) {
  return (
    <Text
      accessibilityRole={tone === "bad" ? "alert" : undefined}
      style={[styles.panelLine, TONE[tone]]}
    >
      {children}
    </Text>
  );
}

/**
 * The screen while the invite and the session are read: the outline, quiet,
 * and the still shape of the words and of the panel. Nothing on it says what
 * the visitor has until the reads are in. The panel is held at its usual
 * height (a line, the main button, the Terms line), so the panel doesn't pop
 * in under the house when they are (#3436).
 */
export function JoinHolding() {
  return (
    <JoinFrame
      label={JOIN_WORDS.noChapterEyebrow}
      heading={
        <Skeleton label={JOIN_WORDS.noChapterEyebrow}>
          <View style={styles.holding}>
            <SkeletonLine width="medium" />
            <SkeletonLine width="long" />
            <SkeletonLine width="medium" />
          </View>
        </Skeleton>
      }
      house={(width) => <House state="outline" width={width} />}
      panel={
        <View
          testID="join-holding-panel"
          style={styles.holdingPanel}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <SkeletonLine width="long" size="meta" />
          <View style={styles.holdingButton} />
          <SkeletonLine width="medium" size="meta" />
        </View>
      }
    />
  );
}

const TONE = StyleSheet.create({
  muted: { color: color.textMuted },
  faint: { ...text("caption"), color: color.textFaint },
  bad: { color: color.bad },
  ok: { color: color.ok },
});

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: color.ground },
  fill: { flex: 1 },
  content: {
    flexGrow: 1,
    gap: space[6],
    paddingHorizontal: size.screenInset,
  },
  heading: { gap: space[2] },
  house: { alignItems: "center" },
  panel: {
    marginTop: "auto",
    gap: space[3],
    padding: size.panePad,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
  },
  eyebrow: { ...text("meta", "semibold"), color: color.textMuted },
  gold: { color: color.houseGold },
  title: { ...text("display", "bold"), color: color.text },
  lineRow: { flexDirection: "row", alignItems: "center", gap: space[2] },
  line: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  panelLine: { ...text("meta"), textAlign: "center" },
  holding: { gap: space[3] },
  // The panel's own gap, its lines centred as `PanelLine` and the Terms line are.
  holdingPanel: { gap: space[3], alignItems: "center" },
  // Where the panel's main button will be, at its size.
  holdingButton: {
    alignSelf: "stretch",
    height: size.controlLarge,
    borderRadius: radius.button,
    backgroundColor: color.fillActive,
  },
});
