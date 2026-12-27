"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import {
  MINUTES_PAGE_EDITOR_COPY,
  bulletJoinUp,
  bulletLinesOf,
  bulletSplit,
  bulletTextOf,
} from "@repo/validation";
import { Point, Points } from "@repo/ui/web/points";
import { AddMore } from "./add-more";
import { PaperField } from "@repo/ui/web/paper-field";

type Caret = { focus: number; caret: number };

/**
 * Lines being written, as they read (`@repo/ui`'s `Points`): the minutes' In
 * short and Announcements. The phone's `BulletBox`
 * (`apps/mobile/frapp/ui/bullet-box.tsx`) keeps the same rules, all from
 * `@repo/validation`:
 *
 * - Enter splits the line at the caret, and the rest starts a new one under
 *   it (`bulletSplit`). Shift+Enter does the same: there is no line break
 *   inside one.
 * - Backspace at the start of a line joins it to the one above, the caret
 *   where they meet (`bulletJoinUp`).
 * - A pasted block becomes a line each, markers taken off (`bulletLinesOf`).
 * - The value is the section's text, one line each, blank ones dropped
 *   (`bulletTextOf`). A blank line being typed in stays on screen.
 *
 * Add a line, under them, puts one more at the foot.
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
  /** What the first, empty line says. */
  placeholder?: string;
  /** Just opened, to be typed in at once. */
  autoFocus?: boolean;
}) {
  // The lines as typed, a blank one under the caret included, which the
  // section's text would drop.
  const [lines, setLines] = useState(() => bulletLinesOf(value));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    // The text changed from outside (Load their version, Cancel): take it.
    setSeen(value);
    if (value !== bulletTextOf(lines)) setLines(bulletLinesOf(value));
  }
  const fields = useRef<(HTMLTextAreaElement | null)[]>([]);
  /** Where a split, a join or a paste puts the caret, once its lines draw. */
  const focusing = useRef<Caret | null>(null);

  useLayoutEffect(() => {
    const to = focusing.current;
    focusing.current = null;
    const field = to ? fields.current[to.focus] : null;
    if (to && field) {
      field.focus();
      field.setSelectionRange(to.caret, to.caret);
    }
  }, [lines]);

  function commit(next: string[], to?: Caret): void {
    setLines(next);
    const text = bulletTextOf(next);
    setSeen(text);
    if (text !== value) onChange(text);
    if (to) focusing.current = to;
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>, index: number) {
    if (event.nativeEvent.isComposing) return;
    const field = event.currentTarget;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    if (event.key === "Enter") {
      event.preventDefault();
      const line = lines[index] ?? "";
      const cut = [...lines];
      cut[index] = line.slice(0, start) + line.slice(end);
      const done = bulletSplit(cut, index, start);
      commit(done.lines, done);
      return;
    }
    if (event.key === "Backspace" && start === 0 && end === 0) {
      const joined = bulletJoinUp(lines, index);
      if (!joined) return;
      event.preventDefault();
      commit(joined.lines, joined);
    }
  }

  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>, index: number) {
    const pasted = event.clipboardData.getData("text");
    if (!/\r?\n/u.test(pasted)) return;
    event.preventDefault();
    const field = event.currentTarget;
    const line = lines[index] ?? "";
    const before = line.slice(0, field.selectionStart);
    const after = line.slice(field.selectionEnd);
    const parts = bulletLinesOf(pasted);
    const made = parts.map((part, at) => (at === 0 ? before + part : part));
    const lastIndex = made.length - 1;
    const caret = made[lastIndex]?.length ?? 0;
    made[lastIndex] = (made[lastIndex] ?? "") + after;
    const next = [...lines];
    next.splice(index, 1, ...made);
    commit(next, { focus: index + lastIndex, caret });
  }

  function addLine() {
    const last = lines.length - 1;
    // One is already waiting to be typed in.
    if (!lines[last]?.trim()) {
      fields.current[last]?.focus();
      return;
    }
    commit([...lines, ""], { focus: last + 1, caret: 0 });
  }

  return (
    <div className="fr:flex fr:flex-col">
      <Points>
        {lines.map((line, index) => (
          <Point
            key={index}
            words={(atClass) => (
              <PaperField
                ref={(node) => {
                  fields.current[index] = node;
                }}
                at={atClass}
                on="page"
                value={line}
                label={label}
                autoFocus={autoFocus && index === 0}
                placeholder={
                  index === 0 && lines.length === 1 ? placeholder : ""
                }
                onChange={(typed) => {
                  const next = [...lines];
                  next[index] = typed;
                  commit(next);
                }}
                onKeyDown={(event) => onKeyDown(event, index)}
                onPaste={(event) => onPaste(event, index)}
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
    </div>
  );
}
