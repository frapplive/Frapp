"use client";

import { type Ref, useEffect, useRef, useState } from "react";
import { motion } from "@repo/theme/tokens";
import { typedCode } from "@repo/validation";
import { cn } from "./cn";
import { webMoveTimer } from "./content-ready";
import { FIELD_BOX_CLASS } from "./filled-field";
import { useOnHouse } from "@repo/ui/web/stands-on";
import { usePrefersReducedMotion } from "@repo/ui/web/reduced-motion";

/** How far the boxes go each way when a code is wrong. */
const SHAKE = [0, -8, 6, -4, 2, 0].map((x) => ({
  transform: `translateX(${x}px)`,
}));

/**
 * An emailed code as one box per digit, across the whole width (Paul,
 * 2026-12-23: "Email code should take full width not be left justified"), as
 * the phone's are. One field holds the code over the boxes, so a phone's
 * suggestion from Mail (`one-time-code`), a paste or typing all fill it the
 * same way, and a press on any box puts the caret back in it. A box with a
 * digit in it is edged in Frapp's gold over the house, since Frapp speaks
 * there before it knows the chapter, and all of them are while it is checked.
 *
 * The field keeps the focus while a code is checked and after a wrong one:
 * it is never disabled, which on a phone puts the keyboard away. What is
 * typed while it is checked is left out.
 */
export function CodeBoxes({
  value,
  onChange,
  length,
  label,
  checking = false,
  wrong = 0,
  invalid = false,
  describedBy,
  autoFocus = false,
  onComplete,
  ref,
}: {
  value: string;
  onChange: (value: string) => void;
  length: number;
  /** What the code is, for a screen reader: "6-digit code". */
  label: string;
  /** The whole code is in, and on its way to being checked. */
  checking?: boolean;
  /** How many codes were wrong. Each one more shakes the boxes. */
  wrong?: number;
  invalid?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
  /** Called with the code once the last box is filled. */
  onComplete?: (code: string) => void;
  /** The field, for a page that puts the caret back in it. */
  ref?: Ref<HTMLInputElement>;
}) {
  const onHouse = useOnHouse();
  const reduced = usePrefersReducedMotion();
  const row = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  // The box the next digit goes into.
  const next = Math.min(value.length, length - 1);

  const shaken = useRef(wrong);
  useEffect(() => {
    if (shaken.current === wrong) return;
    shaken.current = wrong;
    if (reduced) return;
    row.current?.animate?.(SHAKE, { duration: motion.context.duration });
  }, [wrong, reduced]);

  const edgeClass = (at: number) => {
    // After a wrong code too: it is where the next one is typed.
    if (focused && !checking && at === next) {
      return onHouse ? "fr:border-text" : "fr:border-accent-text";
    }
    if (invalid) return onHouse ? "fr:border-bad" : "fr:border-bad-edge";
    const filled = checking || at < value.length;
    if (onHouse && filled) return "fr:border-house-gold";
    return onHouse ? "fr:border-control-edge" : "fr:border-transparent";
  };

  return (
    <div className="fr:relative">
      <div ref={row} aria-hidden="true" className="fr:flex fr:gap-2">
        {Array.from({ length }, (_, at) => (
          <span
            key={at}
            className={cn(
              "fr:flex fr:h-code-box fr:min-w-0 fr:flex-1 fr:items-center fr:justify-center fr:text-display-small fr:font-semibold fr:tabular-nums fr:text-text fr:transition-colors",
              FIELD_BOX_CLASS,
              onHouse ? "fr:bg-on-house-field" : "fr:bg-fill-control",
              edgeClass(at),
            )}
          >
            {value[at] ?? ""}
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
          const code = typedCode(event.target.value, value, length);
          if (checking || code === null) return;
          // The last digit is what sends it, and no press the page sees: the
          // wait for what it opens begins here.
          if (code.length === length) webMoveTimer.press();
          onChange(code);
          if (code.length === length) onComplete?.(code);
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
