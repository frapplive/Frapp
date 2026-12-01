import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { FRAPP_UI_COPY } from "@repo/validation";
import { color, elevation, motion, radius, size, space, text } from "../theme";
import { Button } from "./button";
import { Layer } from "./layer";

type DialogProps = {
  open: boolean;
  /** The question: "Discard your changes?". */
  title: string;
  /** One line that says something the title doesn't (P1.5). */
  body?: string;
  /** The answers: small buttons, the safe one first, at the trailing edge. */
  children: ReactNode;
  /** What a tap outside, Android's back and a screen reader's escape do: the safe answer. */
  onClose: () => void;
};

/**
 * A short question, centred (R9bPhones, "Closing with changes not saved").
 * Solid, with a soft dark shadow, over a dim. Anything longer than a
 * question is a screen or a sheet, not a dialog.
 */
export function Dialog({ open, title, body, children, onClose }: DialogProps) {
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
          accessibilityLabel={FRAPP_UI_COPY.close}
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
          {body ? <Text style={styles.body}>{body}</Text> : null}
          <View style={styles.answers}>{children}</View>
        </View>
      </Animated.View>
    </Layer>
  );
}

type DiscardChangesProps = {
  open: boolean;
  /** What would be lost, in the screen's own words: "You changed your major and have not saved it." */
  body?: string;
  onKeep: () => void;
  onDiscard: () => void;
};

/**
 * The unsaved-changes guard's question (Paul, 2026-11-30): Cancel or the X
 * on a form with changes asks first, and only then. Leaving any other way
 * keeps the draft and asks nothing. The words are the same on web.
 */
export function DiscardChanges({
  open,
  body,
  onKeep,
  onDiscard,
}: DiscardChangesProps) {
  const copy = FRAPP_UI_COPY.discardChanges;
  return (
    <Dialog open={open} title={copy.title} body={body} onClose={onKeep}>
      <Button label={copy.keep} size="small" onPress={onKeep} />
      <Button
        kind="quietDanger"
        label={copy.discard}
        size="small"
        onPress={onDiscard}
      />
    </Dialog>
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
    padding: size.screenPad,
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
  title: { ...text("title"), color: color.text },
  body: { ...text("label"), color: color.textMuted, marginTop: space[1] },
  answers: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: space[2],
    marginTop: space[4],
  },
});
