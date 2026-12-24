import { type ReactNode, useEffect, useRef } from "react";
import { Keyboard, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { type SheetCloseHow, SheetRecord } from "@repo/hooks/sheet-record";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { color, lifted, motion, radius, size, space, text } from "../theme";
import { Layer } from "./layer";

type DialogProps = {
  open: boolean;
  /** The question: "Discard your changes?". */
  title: string;
  /** The picture of who it is about, over the title, as web's. */
  lead?: ReactNode;
  /** One muted line that says something the title doesn't. */
  line?: string;
  /** The answers: base (36) buttons, the safe one first, at the trailing edge. */
  actions: ReactNode;
  /**
   * What Android's back, a screen reader's escape and a tap outside do: the
   * safe answer. Once the keyboard has been up for a field in the box, a tap
   * outside only puts it away and never closes, so what was typed stays; a
   * dialog with no field (a question, a choice) closes on it as before.
   */
  onClose: () => void;
  /** A short body under the line: one field, one choice. */
  children?: ReactNode;
  /**
   * The name it is recorded under when it opens and closes (#8313), when
   * its title is built at runtime. Fixed wording needs none.
   */
  track?: string;
};

/**
 * A short question, centred (R9bPhones, "Closing with changes not saved").
 * Solid, with a soft dark shadow, over a dim. Anything longer than a
 * question is a screen or a sheet, not a dialog.
 */
export function Dialog({
  open,
  title,
  lead,
  line,
  actions,
  onClose,
  children,
  track,
}: DialogProps) {
  // Whether a field in the box has had the keyboard up while it is open:
  // then the box holds typing, and a tap outside must not throw it away.
  const typed = useRef(false);
  const closeHowRef = useRef<SheetCloseHow>("app");
  useEffect(() => {
    if (!open) return;
    typed.current = false;
    const shown = Keyboard.addListener("keyboardDidShow", () => {
      typed.current = true;
    });
    return () => shown.remove();
  }, [open]);
  if (!open) return null;
  // A tap on the dim puts the keyboard away first. In a box that held typing
  // it does nothing more: what was typed stays until Cancel or Save
  // (2026-12-14, a tap outside dropped an edited name). A box with no field
  // closes, its safe answer.
  const outside = () => {
    if (Keyboard.isVisible()) Keyboard.dismiss();
    else if (!typed.current) {
      closeHowRef.current = "outside";
      onClose();
    }
  };
  const back = () => {
    closeHowRef.current = "back";
    onClose();
  };
  return (
    <Layer onBack={back} onOutside={outside}>
      <SheetRecord name={track ?? title} closeHowRef={closeHowRef} />
      {/* The box is centred in what the keyboard leaves, in flow, so the
        avoiding area's padding lifts it and Save is never under the keys. */}
      <KeyboardAvoidingArea style={styles.centre} pointerEvents="box-none">
        <Animated.View
          style={styles.place}
          pointerEvents="box-none"
          entering={FadeIn.duration(motion.standard.duration)}
          exiting={FadeOut.duration(motion.standard.duration)}
        >
          <View
            style={styles.dialog}
            accessibilityRole="alert"
            accessibilityViewIsModal
            onAccessibilityEscape={onClose}
          >
            {lead ? <View style={styles.lead}>{lead}</View> : null}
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
  centre: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  place: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: size.screenInset,
  },
  dialog: {
    width: "100%",
    maxWidth: size.dialogPhone,
    paddingTop: space[4.5],
    paddingHorizontal: space[5],
    paddingBottom: space[5],
    borderRadius: radius.pane,
    borderWidth: 1,
    ...lifted("onDim"),
  },
  lead: { flexDirection: "row", marginBottom: space[3] },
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
