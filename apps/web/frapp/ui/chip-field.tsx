"use client";

import type { ReactNode, RefObject } from "react";
import { cn } from "./cn";
import {
  FIELD_FOCUS_WITHIN_CLASS,
  FIELD_GROWS_CLASS,
  FIELD_REST_CLASS,
} from "./filled-field";

/**
 * The box a To is typed in: what is picked as chips, then the input, in one
 * field that grows a line at a time (Mail's and Messages'). New message's
 * people and an invite's addresses. The phone's is `ToField`
 * (`apps/mobile/frapp/ui/to-field.tsx`). A press anywhere in it is a press in
 * its input, which keeps the focus and what is half typed in it.
 *
 * Under a finger each chip's X reaches 9 above and below its chip and 8 past
 * its edge (`REACH_CLASS`), so the gaps open to keep two reaches, or a reach
 * and the input, from overlapping (#6940).
 */
export function ChipField({
  inputRef,
  children,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  /** The chips, then the input. */
  children: ReactNode;
}) {
  return (
    <div
      onMouseDown={(event) => {
        // The browser would take the focus off the input first, and leaving
        // it is what turns what is typed into a chip.
        if (event.target !== inputRef.current) event.preventDefault();
      }}
      onClick={() => inputRef.current?.focus()}
      className={cn(
        "fr:flex fr:min-h-control-large fr:cursor-text fr:flex-wrap fr:items-center fr:gap-1.5 fr:px-control-inset fr:py-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5",
        FIELD_GROWS_CLASS,
        FIELD_REST_CLASS,
        FIELD_FOCUS_WITHIN_CLASS,
      )}
    >
      {children}
    </div>
  );
}
