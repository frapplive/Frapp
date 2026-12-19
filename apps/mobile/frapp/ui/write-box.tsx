import type { ReactNode, RefObject } from "react";
import { StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import {
  color,
  composerAnatomy,
  radius,
  size,
  space,
  text,
  useEntryPad,
} from "../theme";

/**
 * A box to write more than a line in and send: Frapp Intelligence's field,
 * and the note box a recording's notes are added with. One shape for both,
 * so the two can't drift (one component per job). It grows with what is
 * typed, up to its tallest, then scrolls; its tallest grows with the
 * phone's text size, so larger type still gets the same number of lines.
 * Return is a new line, as in every phone's chat; the `send` control sends.
 *
 * `row` is one line with its mark before the words and Send after them,
 * Send staying at the foot as the words grow. `tall` is the start box: the words over a foot row that
 * holds the mark and Send.
 *
 * `mic` sits just before Send, as the chat composer's does. While dictation
 * listens or tidies (`dictating`), the words give way to what was heard and
 * the controls row under them (cancel, the voice line, Stop, Send), in
 * both layouts, as the composer stacks while it listens.
 */
export function WriteBox({
  field,
  layout,
  value,
  onChange,
  placeholder,
  label,
  maxLength,
  mark,
  mic,
  send,
  dictating = null,
  autoFocus = false,
  onBlur,
}: {
  field?: RefObject<TextInput | null>;
  layout: "row" | "tall";
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** What the field is for, for a screen reader. */
  label: string;
  maxLength: number;
  /** A quiet mark that says what the box is: Ask's spark, a recording's dot. */
  mark?: ReactNode;
  /** The dictation mic, before Send. */
  mic?: ReactNode;
  /** The box's `SendButton`. */
  send: ReactNode;
  /** While dictation listens or tidies: what was heard, and the controls under it. */
  dictating?: { heard: ReactNode; tools: ReactNode } | null;
  /** Opened to be typed in at once: the keyboard comes up with it. */
  autoFocus?: boolean;
  /** The typing stopped: the keyboard went, or something else was pressed. */
  onBlur?: () => void;
}) {
  const tall = layout === "tall";
  // The tallest it grows is set in points for the app's own type size.
  const scale = Math.max(1, useWindowDimensions().fontScale);
  const pad = useEntryPad("body", space[1.5]);
  const words = (
    <TextInput
      ref={field}
      multiline
      value={value}
      maxLength={maxLength}
      placeholder={placeholder}
      placeholderTextColor={color.textFaint}
      accessibilityLabel={label}
      autoFocus={autoFocus}
      onBlur={onBlur}
      onChangeText={onChange}
      style={[
        styles.words,
        tall ? styles.wordsTall : styles.wordsRow,
        pad,
        { maxHeight: (tall ? size.fieldAreaTall : size.fieldArea) * scale },
      ]}
    />
  );
  if (dictating !== null) {
    return (
      <View style={[styles.box, styles.boxTall, !tall && styles.boxStacked]}>
        {dictating.heard}
        <View style={styles.tools}>{dictating.tools}</View>
      </View>
    );
  }
  return tall ? (
    <View style={[styles.box, styles.boxTall]}>
      {words}
      <View style={styles.tallFoot}>
        {mark}
        <View style={styles.footEnd}>
          {mic}
          {send}
        </View>
      </View>
    </View>
  ) : (
    <View style={[styles.box, styles.boxRow, !mark && styles.boxRowBare]}>
      {mark ? <View style={styles.markSlot}>{mark}</View> : null}
      {words}
      {mic}
      {send}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderColor: color.fieldEdge,
    backgroundColor: color.fillField,
  },
  boxTall: {
    gap: space[1],
    borderRadius: radius.group,
    paddingHorizontal: space[4],
    paddingTop: space[2.5],
    paddingBottom: space[2],
  },
  boxRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: space[2.5],
    minHeight: size.composer,
    borderRadius: radius.composer,
    paddingVertical: space[1.5],
    paddingRight: space[1.5],
    paddingLeft: space[4],
  },
  // A one-row box keeps its corner while it stacks to listen.
  boxStacked: { borderRadius: radius.composer },
  // No mark: the words start where a composer's do with no plus before them.
  boxRowBare: { paddingLeft: composerAnatomy.fieldStart },
  // The gap keeps a mark that fills its room (a recording's level) off Send.
  tallFoot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[2],
  },
  // Mic and Send keep to the end whether or not a mark leads the row.
  footEnd: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    marginLeft: "auto",
  },
  tools: { flexDirection: "row", alignItems: "center", gap: space[2] },
  markSlot: { height: size.control, justifyContent: "center" },
  words: {
    ...text("body"),
    color: color.text,
    textAlignVertical: "top",
  },
  // The start box: about two lines tall at least (web's two rows), and the
  // box's whole width.
  wordsTall: { minHeight: size.composer },
  wordsRow: { flex: 1 },
});
