"use client";

import {
  Children,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type RefObject,
} from "react";
import { BARE_ENTRY_CLASS } from "../field-control/field-control.web";
import { webLook } from "../look/web";
import type { ToFieldLook } from "./to-field.look";
import type { ToFieldProps } from "./to-field.model";

const uiClass = webLook<ToFieldLook>("to-field");

/**
 * Under a finger each chip's X reaches 9 above and below its chip and 8 past
 * its edge (`REACH_CLASS`), so the gaps open to keep two reaches, or a reach
 * and the box, from overlapping (#6940), and so does the room above and below
 * them, or a reach past the edge would give one line a scroll bar.
 */
const LINES_CLASS =
  "fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5 fr:pointer-coarse:py-2.5";
const FRAME_CLASS =
  "fr:overflow-x-hidden fr:overflow-y-auto fr:transition-colors";
const TYPED_IN_CLASS = `${FRAME_CLASS} fr:cursor-text`;
/** It starts from nothing and takes what its line has left. */
const QUERY_CLASS = `fr:basis-0 fr:text-ellipsis ${BARE_ENTRY_CLASS}`;

export function ToField({
  label,
  inputLabel,
  chips,
  inputRef,
  onBackspaceEmpty,
  closed = false,
  onKeyDown,
  ...input
}: ToFieldProps & {
  /** For a page that puts the caret back in it. */
  inputRef?: RefObject<HTMLInputElement | null>;
} & Omit<
    ComponentProps<"input">,
    keyof ToFieldProps | "className" | "aria-label" | "ref"
  >) {
  const own = useRef<HTMLInputElement>(null);
  const box = inputRef ?? own;
  const frame = useRef<HTMLDivElement>(null);
  // Whoever is added pushes the box down a line, so the lines follow it. One
  // taken out from among the first leaves them where they were.
  const picked = Children.count(chips);
  const had = useRef(0);
  useLayoutEffect(() => {
    if (picked > had.current && frame.current) {
      frame.current.scrollTop = frame.current.scrollHeight;
    }
    had.current = picked;
  }, [picked]);
  return (
    <div
      ref={frame}
      onMouseDown={(event) => {
        // The browser would take the focus off the box first, and leaving it
        // is what turns what is typed into a chip.
        if (event.target !== box.current) event.preventDefault();
      }}
      onClick={() => box.current?.focus()}
      className={uiClass(
        "frame",
        { focus: "typing" },
        closed ? FRAME_CLASS : TYPED_IN_CLASS,
      )}
    >
      <div className={uiClass("lines", {}, LINES_CLASS)}>
        <span aria-hidden="true" className={uiClass("label")}>
          {label}
        </span>
        {chips}
        {closed ? null : (
          <input
            type="text"
            {...input}
            ref={box}
            aria-label={inputLabel}
            onKeyDown={(event) => {
              onKeyDown?.(event);
              if (event.defaultPrevented) return;
              if (event.key === "Backspace" && !input.value) onBackspaceEmpty();
            }}
            className={uiClass("query", {}, QUERY_CLASS)}
          />
        )}
      </div>
    </div>
  );
}
