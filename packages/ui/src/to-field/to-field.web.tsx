"use client";

import { useRef, type ComponentProps, type RefObject } from "react";
import { BARE_ENTRY_CLASS } from "../field-control/field-control.web";
import { webLook } from "../look/web";
import type { ToFieldLook } from "./to-field.look";
import type { ToFieldProps } from "./to-field.model";

const uiClass = webLook<ToFieldLook>("to-field");

/**
 * Under a finger each chip's X reaches 9 above and below its chip and 8 past
 * its edge (`REACH_CLASS`), so the gaps open to keep two reaches, or a reach
 * and the box, from overlapping (#6940).
 */
const FRAME_CLASS =
  "fr:shrink fr:transition-colors fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5";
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
  return (
    <div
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
  );
}
