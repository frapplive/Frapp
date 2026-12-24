import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { JOIN_WORDS } from "@repo/validation";
import { color, radius, size, space, text } from "../../theme";
import { Wash } from "../../ui/wash";

/**
 * A question after the invite, on the phone (the "Jordan joining" lane of
 * `O-Paths`, 3 and 4): the dashes that say where you are among the
 * questions, the title, what the question shows, and its answer at the
 * foot. Web asks its one question in a dialog (`welcome-page.tsx`); the
 * phone gives each its own screen, as the lane draws them.
 */
export function StepFrame({
  step,
  of,
  title,
  children,
  foot,
}: {
  /** Which question this is, from 1. */
  step: number;
  /** How many questions this person is asked. */
  of: number;
  title: string;
  children: ReactNode;
  foot: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.frame}>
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
        <View
          accessible
          accessibilityLabel={JOIN_WORDS.stepOf(step, of)}
          style={styles.dashes}
        >
          {Array.from({ length: of }, (_, index) => (
            <View
              key={index}
              style={[styles.dash, index < step && styles.dashDone]}
            />
          ))}
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <View style={styles.body}>{children}</View>
        {foot ? <View style={styles.foot}>{foot}</View> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: color.ground },
  fill: { flex: 1 },
  content: {
    flexGrow: 1,
    gap: space[5],
    paddingHorizontal: size.screenInset,
  },
  dashes: { flexDirection: "row", gap: space[1.5] },
  dash: {
    width: size.stepDash,
    height: size.stepDashHeight,
    borderRadius: radius.full,
    backgroundColor: color.lineStrong,
  },
  dashDone: { backgroundColor: color.text },
  title: { ...text("display", "bold"), color: color.text },
  body: { gap: space[4] },
  foot: {
    marginTop: "auto",
    gap: space[2],
    padding: size.panePad,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
  },
});
