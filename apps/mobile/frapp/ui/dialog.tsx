import type { ReactNode } from "react";
import { Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { CONTROL_WORDS } from "@repo/validation";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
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
  /**
   * What Android's back, a screen reader's escape and a tap outside do: the
   * safe answer. A dialog holding a field never closes on a tap outside, so
   * putting the keyboard away there never throws away what was typed.
   */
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
  // A tap on the dim puts the keyboard away first. With a field in the box
  // it does nothing more: what was typed stays until Cancel or Save
  // (2026-12-14, a tap outside dropped an edited name).
  const outside = () => {
    if (Keyboard.isVisible()) Keyboard.dismiss();
    else if (!children) onClose();
  };
  return (
    <Layer onBack={onClose}>
      {/* The box rides above the keyboard, so Save is never under it. */}
      <KeyboardAvoidingArea
        style={StyleSheet.absoluteFill}
        pointerEvents="box-none"
      >
        <Animated.View
          style={styles.scrim}
          entering={FadeIn.duration(motion.standard.duration)}
          exiting={FadeOut.duration(motion.standard.duration)}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel={CONTROL_WORDS.close}
            onPress={outside}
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
      </KeyboardAvoidingArea>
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
