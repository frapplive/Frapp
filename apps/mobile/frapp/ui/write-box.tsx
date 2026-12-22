import type { ReactNode, RefObject } from "react";
import { StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { color, composerAnatomy, radius, size, space, text } from "../theme";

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
  send,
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
  /** The box's `SendButton`. */
  send: ReactNode;
  /** Opened to be typed in at once: the keyboard comes up with it. */
  autoFocus?: boolean;
  /** The typing stopped: the keyboard went, or something else was pressed. */
  onBlur?: () => void;
}) {
  const tall = layout === "tall";
  // The tallest it grows is set in points for the app's own type size.
  const scale = Math.max(1, useWindowDimensions().fontScale);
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
        { maxHeight: (tall ? size.fieldAreaTall : size.fieldArea) * scale },
      ]}
    />
  );
  return tall ? (
    <View style={[styles.box, styles.boxTall]}>
      {words}
      <View style={styles.tallFoot}>
        {mark}
        {send}
      </View>
    </View>
  ) : (
    <View style={[styles.box, styles.boxRow, !mark && styles.boxRowBare]}>
      {mark ? <View style={styles.markSlot}>{mark}</View> : null}
      {words}
      {send}
    </View>
  );
}

const styles = StyleSheet.create({
  // The text fields' one fill with no outline (#8315); the edge is kept,
  // clear, so the box's size holds.
  box: {
    borderWidth: 1,
    borderColor: color.clear,
    backgroundColor: color.fillControl,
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
  // No mark: the words start where a composer's do with no plus before them.
  boxRowBare: { paddingLeft: composerAnatomy.fieldStart },
  // The gap keeps a mark that fills its room (a recording's level) off Send.
  tallFoot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[2],
  },
  markSlot: { height: size.control, justifyContent: "center" },
  words: {
    ...text("body"),
    color: color.text,
    paddingVertical: space[1.5],
    textAlignVertical: "top",
  },
  // The start box: about two lines tall at least (web's two rows), and the
  // box's whole width.
  wordsTall: { minHeight: size.composer },
  wordsRow: { flex: 1 },
});
