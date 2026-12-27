"use client";

import { type Ref, useEffect, useRef, useState } from "react";
import { motion } from "@repo/theme/tokens";
import { typedCode } from "@repo/validation";
import { pressedByKey } from "../hold-content/hold-content.model";
import { webLook } from "../look/web";
import { usePrefersReducedMotion } from "../reduced-motion/reduced-motion.web";
import { useOnHouse } from "../stands-on/stands-on.web";
import type { CodeBoxesLook } from "./code-boxes.look";
import { type CodeBoxesProps, edgeOf, SHAKE } from "./code-boxes.model";

const uiClass = webLook<CodeBoxesLook>("code-boxes");

const SHAKEN = [0, ...SHAKE].map((x) => ({ transform: `translateX(${x}px)` }));

export function CodeBoxes({
  describedBy,
  ref,
  ...code
}: CodeBoxesProps & {
  /** The line that says why it is `invalid`. */
  describedBy?: string;
  /** The field, for a page that puts the caret back in it. */
  ref?: Ref<HTMLInputElement>;
}) {
  const { value, onChange, length, label, onComplete } = code;
  const { checking = false, wrong = 0, invalid, autoFocus = false } = code;
  const onHouse = useOnHouse();
  const reduced = usePrefersReducedMotion();
  const row = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);

  const shaken = useRef(wrong);
  useEffect(() => {
    if (shaken.current === wrong) return;
    shaken.current = wrong;
    if (reduced) return;
    row.current?.animate?.(SHAKEN, { duration: motion.context.duration });
  }, [wrong, reduced]);

  return (
    <div className="fr:relative">
      <div ref={row} aria-hidden="true" className={uiClass("row")}>
        {Array.from({ length }, (_, at) => (
          <span
            key={at}
            className={uiClass(
              "box",
              {
                on: onHouse ? "house" : undefined,
                edge: edgeOf(at, { ...code, focused, onHouse }),
              },
              "fr:transition-colors",
            )}
          >
            <span className={uiClass("digit", {}, "fr:tabular-nums")}>
              {value[at] ?? ""}
            </span>
          </span>
        ))}
      </div>
      <input
        ref={ref}
        aria-label={label}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        aria-busy={checking ? true : undefined}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus={autoFocus}
        data-autofocus={autoFocus ? "" : undefined}
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => {
          const typed = typedCode(event.target.value, value, length);
          if (checking || typed === null) return;
          // The last digit is what sends it, and no press the page sees: the
          // wait for what it opens begins here.
          if (typed.length === length) pressedByKey();
          onChange(typed);
          if (typed.length === length) onComplete?.(typed);
        }}
        onSelect={({ currentTarget: field }) => {
          // Always after the last digit: a press on a box would put it among
          // them, where nobody sees it.
          const end = field.value.length;
          if (field.selectionStart === end) return;
          if (field.selectionStart === field.selectionEnd) {
            field.setSelectionRange(end, end);
          }
        }}
        className="fr:absolute fr:inset-0 fr:size-full fr:cursor-text fr:border-0 fr:p-0 fr:text-body-large fr:text-transparent fr:opacity-unseen"
      />
    </div>
  );
}
