import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { CONTROL_WORDS } from "@repo/validation";
import { color, elevation, motion, radius, size, space, text } from "../theme";
import { Layer } from "./layer";

type DialogProps = {
  open: boolean;
  /** The question: "Discard your changes?". */
  title: string;
  /** One muted line that says something the title doesn't (P1.5). */
  line?: string;
  /** The answers: base (36) buttons, the safe one first, at the trailing edge. */
  actions: ReactNode;
  /** What a tap outside, Android's back and a screen reader's escape do: the safe answer. */
  onClose: () => void;
  /** A short body under the line: one field, one choice. */
  children?: ReactNode;
};

/**
 * A short question, centred (R9bPhones, "Closing with changes not saved").
 * Solid, with a soft dark shadow, over a dim. Anything longer than a
 * question is a screen or a sheet, not a dialog.
 */
export function Dialog({
  open,
  title,
  line,
  actions,
  onClose,
  children,
}: DialogProps) {
  if (!open) return null;
  return (
    <Layer onBack={onClose}>
      <Animated.View
        style={styles.scrim}
        entering={FadeIn.duration(motion.standard.duration)}
        exiting={FadeOut.duration(motion.standard.duration)}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel={CONTROL_WORDS.close}
          onPress={onClose}
        />
        <View
          style={styles.dialog}
          accessibilityRole="alert"
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
        >
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {line ? <Text style={styles.line}>{line}</Text> : null}
          {children ? <View style={styles.body}>{children}</View> : null}
          <View style={styles.actions}>{actions}</View>
        </View>
      </Animated.View>
    </Layer>
  );
}

const styles = StyleSheet.create({
  scrim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    padding: size.screenInset,
    backgroundColor: color.scrim,
  },
  dialog: {
    width: "100%",
    maxWidth: size.dialogPhone,
    paddingTop: space[4.5],
    paddingHorizontal: space[5],
    paddingBottom: space[5],
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.raised,
    ...elevation("dialog"),
  },
  title: { ...text("heading"), color: color.text },
  line: { ...text("label"), color: color.textMuted, marginTop: space[1] },
  body: { marginTop: space[3] },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: space[2],
    marginTop: space[4],
  },
});
