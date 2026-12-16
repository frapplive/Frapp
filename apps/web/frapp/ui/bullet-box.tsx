"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import {
  bulletJoinUp,
  bulletLinesOf,
  bulletSplit,
  bulletTextOf,
} from "@repo/validation";
import { cn } from "./cn";
import {
  FILLED_FIELD_CLASS,
  FILLED_FOCUS_WITHIN_CLASS,
  FILLED_HOVER_WITHIN_CLASS,
} from "./filled-field";
import { growField } from "./grow-field";

/**
 * A box of bullets: one line a bullet, as the minutes' In short and
 * Announcements are written (R15Meetings, "Writing minutes by hand"). The
 * phone's `BulletBox` (`apps/mobile/frapp/ui/bullet-box.tsx`) keeps the same
 * rules, all from `@repo/validation`:
 *
 * - Enter splits the line at the caret, and the rest starts a new bullet
 *   under it (`bulletSplit`). Shift+Enter does the same: a bullet is one
 *   line, so there is no line break inside one.
 * - Backspace at the start of a line joins it to the one above, the caret
 *   where they meet (`bulletJoinUp`).
 * - A pasted block of lines becomes a bullet each, markers taken off
 *   (`bulletLinesOf`).
 * - The value is the section's text, one bullet a line, blank ones dropped
 *   (`bulletTextOf`). A blank line being typed in stays on screen.
 *
 * A long bullet wraps and its line grows to fit; there is always one line
 * to type in.
 */
export function BulletBox({
  value,
  onChange,
  label,
  placeholder,
  className,
}: {
  /** The section's text, one bullet a line. */
  value: string;
  onChange: (value: string) => void;
  /** What the box is, for a screen reader: "In short". */
  label: string;
  /** What the first, empty line says. */
  placeholder?: string;
  className?: string;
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
  const focusing = useRef<{ focus: number; caret: number } | null>(null);

  // Every line sized to its words after each change, and the caret moved
  // to the line a split or a join made.
  useLayoutEffect(() => {
    for (const field of fields.current) growField(field);
    const to = focusing.current;
    focusing.current = null;
    const field = to ? fields.current[to.focus] : null;
    if (to && field) {
      field.focus();
      field.setSelectionRange(to.caret, to.caret);
    }
  }, [lines]);

  function commit(
    next: string[],
    focus?: { focus: number; caret: number },
  ): void {
    setLines(next);
    const text = bulletTextOf(next);
    setSeen(text);
    if (text !== value) onChange(text);
    if (focus) focusing.current = focus;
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
      commit(...splitAt(bulletSplit(cut, index, start)));
      return;
    }
    if (event.key === "Backspace" && start === 0 && end === 0) {
      const joined = bulletJoinUp(lines, index);
      if (!joined) return;
      event.preventDefault();
      commit(...splitAt(joined));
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
    const made = parts.map((part, at) =>
      at === 0 ? before + part : part,
    );
    const lastIndex = made.length - 1;
    const caret = made[lastIndex]?.length ?? 0;
    made[lastIndex] = (made[lastIndex] ?? "") + after;
    const next = [...lines];
    next.splice(index, 1, ...made);
    commit(next, { focus: index + lastIndex, caret });
  }

  return (
    <ul
      aria-label={label}
      className={cn(
        "fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-1 fr:px-control-inset fr:py-3",
        FILLED_FIELD_CLASS,
        FILLED_HOVER_WITHIN_CLASS,
        FILLED_FOCUS_WITHIN_CLASS,
        className,
      )}
    >
      {lines.map((line, index) => (
        <li key={index} className="fr:flex fr:items-start fr:gap-2.5">
          <span aria-hidden="true" className="fr:shrink-0 fr:text-body fr:text-text-muted">
            •
          </span>
          <textarea
            ref={(node) => {
              fields.current[index] = node;
            }}
            rows={1}
            value={line}
            aria-label={label}
            placeholder={
              index === 0 && lines.length === 1 ? placeholder : undefined
            }
            onChange={(event) => {
              const next = [...lines];
              next[index] = event.target.value.replace(/\r?\n/gu, " ");
              commit(next);
            }}
            onKeyDown={(event) => onKeyDown(event, index)}
            onPaste={(event) => onPaste(event, index)}
            className="fr:block fr:min-w-0 fr:flex-1 fr:resize-none fr:overflow-hidden fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-body fr:text-text fr:outline-none fr:placeholder:text-text-faint"
          />
        </li>
      ))}
    </ul>
  );
}

/** A split or a join as `commit`'s arguments. */
function splitAt(result: {
  lines: string[];
  focus: number;
  caret: number;
}): [string[], { focus: number; caret: number }] {
  return [result.lines, { focus: result.focus, caret: result.caret }];
}
