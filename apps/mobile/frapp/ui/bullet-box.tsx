import { useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import {
  MINUTES_PAGE_EDITOR_COPY,
  bulletJoinUp,
  bulletLinesOf,
  bulletSplit,
  bulletTextOf,
} from "@repo/validation";
import { color, useEntryPad } from "@repo/theme/phone";
import { Point, Points } from "@repo/ui/phone/points";
import { AddMore } from "./add-more";
import { useAccent } from "@repo/ui/phone/around";

type Caret = { start: number; end: number };

/**
 * Lines being written, as they read (`@repo/ui`'s `Points`): the minutes' In
 * short and Announcements. Web's `BulletBox`
 * (`apps/web/frapp/ui/bullet-box.tsx`), with the same rules from
 * `@repo/validation`: Return splits the line at the caret into a new one under
 * it (`bulletSplit`), Backspace at the start of a line joins it to the one
 * above (`bulletJoinUp`), and the value is the section's text, one line each,
 * blank ones dropped (`bulletTextOf`). A pasted block becomes a line each,
 * markers taken off (`bulletLinesOf`). Add a line, under them, puts one more
 * at the foot.
 */
export function BulletBox({
  value,
  onChange,
  label,
  placeholder,
  autoFocus = false,
}: {
  /** The section's text, one bullet a line. */
  value: string;
  onChange: (value: string) => void;
  /** What the lines are, for a screen reader: "In short". */
  label: string;
  /** What the first, empty line says: "A line every member reads first". */
  placeholder?: string;
  /** Just opened, to be typed in at once. */
  autoFocus?: boolean;
}) {
  const accent = useAccent();
  const pad = useEntryPad("answer");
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

  const addLine = () => {
    const last = lines.length - 1;
    // One is already waiting to be typed in.
    if (!lines[last]?.trim()) {
      inputs.current[last]?.focus();
      return;
    }
    commit([...lines, ""]);
    setFocusing({ focus: last + 1, caret: 0 });
  };

  return (
    <View>
      <Points>
        {lines.map((line, index) => (
          <Point
            key={index}
            words={(at) => (
              <TextInput
                ref={(input) => {
                  inputs.current[index] = input;
                }}
                testID={at.testID}
                autoFocus={autoFocus && index === 0}
                value={line}
                accessibilityLabel={label}
                placeholder={
                  index === 0 && lines.length === 1 ? placeholder : undefined
                }
                placeholderTextColor={color.textMuted}
                keyboardAppearance="dark"
                selectionColor={accent.text}
                multiline
                // Return is the next line, never a break inside one.
                submitBehavior="submit"
                onSubmitEditing={() => split(index)}
                onChangeText={(typed) => type(index, typed)}
                onSelectionChange={(event) => {
                  carets.current[index] = event.nativeEvent.selection;
                }}
                onKeyPress={(event) => {
                  if (event.nativeEvent.key === "Backspace") joinUp(index);
                }}
                style={[at.style, styles.input, pad]}
              />
            )}
          />
        ))}
      </Points>
      <AddMore
        track="bullet-box: add a line"
        words={MINUTES_PAGE_EDITOR_COPY.addLine}
        onPress={addLine}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // An Android field comes with room of its own.
  input: { padding: 0 },
});
