import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import {
  bulletJoinUp,
  bulletLinesOf,
  bulletSplit,
  bulletTextOf,
} from "@repo/validation";
import {
  color,
  radius,
  size,
  space,
  text,
  useEntryPad,
} from "@repo/theme/phone";
import { useAccent } from "./provider";

type Caret = { start: number; end: number };

/**
 * A box of bullets: one line a bullet, as the minutes' In short and
 * Announcements are written (R15Meetings, "Writing by hand on the phone").
 * Web's `BulletBox` (`apps/web/frapp/ui/bullet-box.tsx`), with the same
 * rules from `@repo/validation`: Return splits the line at the caret into a
 * new bullet under it (`bulletSplit`), Backspace at the start of a line joins
 * it to the one above (`bulletJoinUp`), and the value is the section's text,
 * one bullet a line, blank ones dropped (`bulletTextOf`). A pasted block of
 * lines becomes a bullet each, markers taken off (`bulletLinesOf`).
 *
 * A long bullet wraps and the box grows with it; there is always one line
 * to type in.
 */
export function BulletBox({
  value,
  onChange,
  label,
  placeholder,
}: {
  /** The section's text, one bullet a line. */
  value: string;
  onChange: (value: string) => void;
  /** What the box is, for a screen reader: "In short". */
  label: string;
  /** What the first, empty line says: "A line every member reads first". */
  placeholder?: string;
}) {
  const accent = useAccent();
  const pad = useEntryPad("body");
  // The lines as typed, a blank one under the caret included, which the
  // section's text would drop.
  const [lines, setLines] = useState(() => bulletLinesOf(value));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    // The text changed from outside (Load their version, Cancel): take it.
    setSeen(value);
    if (value !== bulletTextOf(lines)) setLines(bulletLinesOf(value));
  }
  const inputs = useRef<(TextInput | null)[]>([]);
  const carets = useRef<Caret[]>([]);
  // Where the caret goes once the lines it lands in are drawn.
  const focusing = useRef<{ focus: number; caret: number } | null>(null);
  const [focused, setFocused] = useState<number | null>(null);

  useEffect(() => {
    const next = focusing.current;
    if (!next) return;
    focusing.current = null;
    const input = inputs.current[next.focus];
    input?.focus();
    input?.setSelection?.(next.caret, next.caret);
    carets.current[next.focus] = { start: next.caret, end: next.caret };
  });
  const setFocusing = (next: { focus: number; caret: number }) => {
    focusing.current = next;
  };

  const commit = (next: string[]) => {
    setLines(next);
    const textNow = bulletTextOf(next);
    setSeen(textNow);
    if (textNow !== value) onChange(textNow);
  };

  const type = (index: number, typed: string) => {
    if (/\r?\n/u.test(typed)) {
      // A paste of several lines: a bullet each, the caret on the last.
      const pasted = bulletLinesOf(typed);
      const next = [...lines];
      next.splice(index, 1, ...pasted);
      commit(next);
      const last = index + pasted.length - 1;
      setFocusing({ focus: last, caret: (pasted.at(-1) ?? "").length });
      return;
    }
    const next = [...lines];
    next[index] = typed;
    commit(next);
  };

  const split = (index: number) => {
    const caret = carets.current[index]?.start ?? (lines[index] ?? "").length;
    const done = bulletSplit(lines, index, caret);
    commit(done.lines);
    setFocusing({ focus: done.focus, caret: done.caret });
  };

  const joinUp = (index: number) => {
    const at = carets.current[index] ?? { start: 0, end: 0 };
    if (at.start !== 0 || at.end !== 0) return;
    const done = bulletJoinUp(lines, index);
    if (!done) return;
    commit(done.lines);
    setFocusing({ focus: done.focus, caret: done.caret });
  };

  return (
    <View
      style={[styles.box, focused !== null && { borderColor: accent.text }]}
    >
      {lines.map((line, index) => (
        <View key={index} style={styles.line}>
          <Text
            style={styles.mark}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            •
          </Text>
          <TextInput
            ref={(input) => {
              inputs.current[index] = input;
            }}
            value={line}
            accessibilityLabel={label}
            placeholder={
              index === 0 && lines.length === 1 ? placeholder : undefined
            }
            placeholderTextColor={color.textFaint}
            keyboardAppearance="dark"
            selectionColor={accent.text}
            multiline
            // Return is the next bullet, never a line break inside one.
            submitBehavior="submit"
            onSubmitEditing={() => split(index)}
            onChangeText={(typed) => type(index, typed)}
            onSelectionChange={(event) => {
              carets.current[index] = event.nativeEvent.selection;
            }}
            onKeyPress={(event) => {
              if (event.nativeEvent.key === "Backspace") joinUp(index);
            }}
            onFocus={() => setFocused(index)}
            onBlur={() => setFocused((was) => (was === index ? null : was))}
            // Level with the bullet beside it.
            style={[styles.input, pad]}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: size.screenInset,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[2.5],
    gap: space[1],
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
  },
  line: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  mark: { ...text("body"), color: color.textMuted },
  input: {
    flex: 1,
    paddingHorizontal: 0,
    ...text("body"),
    color: color.text,
  },
});
