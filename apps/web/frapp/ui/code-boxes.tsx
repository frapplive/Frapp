"use client";

import {
  useEffect,
  useRef,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { cn } from "./cn";
import {
  FIELD_BOX_CLASS,
  FIELD_FOCUS_CLASS,
  FIELD_INVALID_CLASS,
  FIELD_REST_CLASS,
} from "./filled-field";

/** Each box is a filled field (`filled-field.ts`), one digit wide and square. */
const BOX_CLASS = cn(
  "fr:size-control-large fr:min-w-0 fr:text-center fr:font-sans fr:text-body-large fr:font-bold fr:text-text fr:outline-none fr:disabled:opacity-disabled",
  FIELD_BOX_CLASS,
  FIELD_INVALID_CLASS,
);

/** A box that isn't the lit one: the field's fill, and the accent's edge typed in. */
const BOX_PLAIN_CLASS = cn(FIELD_REST_CLASS, FIELD_FOCUS_CLASS);

/** The last filled box in Frapp's gold: its edge and a gold tint. */
const GOLD_GLOW_CLASS = "fr:border-house-gold fr:bg-house-gold-wash fr:transition-colors";

/** Only the digits, at most `length` of them. */
export function codeDigits(text: string, length: number): string {
  return text.replace(/\D/g, "").slice(0, length);
}

/**
 * The emailed code as one box per digit (R15Recruit "The email check"), the
 * way Slack's and Apple's sign-in codes read. Typing a digit moves on; Backspace on an
 * empty box goes back and clears that one; a paste anywhere fills from the
 * first box. The first box carries `one-time-code`, so a phone offers the
 * code from Mail above its keyboard.
 *
 * The value is the digits typed so far, never longer than `length`.
 */
export function CodeBoxes({
  value,
  onChange,
  length,
  label,
  invalid = false,
  describedBy,
  disabled = false,
  autoFocus = false,
  glow,
  onComplete,
}: {
  value: string;
  onChange: (value: string) => void;
  length: number;
  /** What the boxes are, for a screen reader: "Code". */
  label: string;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
  /** Puts the caret in the first box on arrival. */
  autoFocus?: boolean;
  /**
   * Lights the last filled box: `gold` where Frapp speaks before it knows
   * the chapter (sign-in, `N-PhoneStates` 1), never the chapter colour.
   */
  glow?: "gold";
  /** Called with the code once the last box is filled. */
  onComplete?: (code: string) => void;
}) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  // The digits as last written, ahead of the next render: moving the focus
  // on runs the next box's focus rule before the new value comes back.
  const written = useRef(value);
  useEffect(() => {
    written.current = value;
  }, [value]);
  const focus = (at: number) => {
    const box = boxes.current[Math.max(0, Math.min(length - 1, at))];
    box?.focus();
    box?.select();
  };

  // Back to the first box when the code is cleared and the boxes answer
  // again (a wrong code), so the member can retype at once: disabling the
  // focused box while it was checked dropped the focus (#6564 review).
  useEffect(() => {
    if (autoFocus && !disabled && value === "") focus(0);
    // `focus` reads only refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus, disabled, value]);

  const write = (next: string, focusAt: number) => {
    const digits = codeDigits(next, length);
    written.current = digits;
    onChange(digits);
    focus(focusAt);
    if (digits.length === length) onComplete?.(digits);
  };

  const onType = (at: number, typed: string) => {
    // A filled box tapped with a caret rather than a selection holds its
    // old digit beside the new one: the new one is what was typed.
    const old = value[at];
    let entered = typed;
    if (old && typed.length === 2) {
      if (typed.startsWith(old)) entered = typed.slice(1);
      else if (typed.endsWith(old)) entered = typed.slice(0, -1);
    }
    const digits = codeDigits(entered, length);
    if (!digits) return;
    // More than one digit landed in a box: a phone's code suggestion, or a
    // fast typist. It fills from here on, over what was there, and keeps
    // the digits after it.
    const next = (
      value.slice(0, at) +
      digits +
      value.slice(at + digits.length)
    ).slice(0, length);
    write(next, at + digits.length);
  };

  const onKeyDown = (at: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace") {
      event.preventDefault();
      if (value[at]) {
        write(value.slice(0, at) + value.slice(at + 1), at);
      } else if (at > 0) {
        write(value.slice(0, at - 1) + value.slice(at), at - 1);
      }
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focus(at - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focus(at + 1);
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const digits = codeDigits(event.clipboardData.getData("text"), length);
    if (!digits) return;
    event.preventDefault();
    write(digits, digits.length);
  };

  // The box the last digit went into, while the code is being typed.
  const lit = glow === "gold" && value.length > 0 ? value.length - 1 : null;

  return (
    <div
      role="group"
      aria-label={label}
      aria-describedby={describedBy}
      className="fr:flex fr:gap-2"
    >
      {Array.from({ length }, (_, at) => (
        <input
          key={at}
          ref={(node) => {
            boxes.current[at] = node;
          }}
          aria-label={`${label}, digit ${at + 1} of ${length}`}
          aria-invalid={invalid ? true : undefined}
          inputMode="numeric"
          autoComplete={at === 0 ? "one-time-code" : "off"}
          // Room for a whole code, so a suggestion lands in one box and
          // `onType` spreads it.
          maxLength={length}
          disabled={disabled}
          autoFocus={autoFocus && at === 0}
          data-glow={lit === at ? "" : undefined}
          value={value[at] ?? ""}
          // The next empty box is the one to type in: a press on a later
          // one still lands where the code continues.
          onFocus={(event) => {
            if (at > written.current.length) focus(written.current.length);
            else event.currentTarget.select();
          }}
          onChange={(event) => onType(at, event.target.value)}
          onKeyDown={(event) => onKeyDown(at, event)}
          onPaste={onPaste}
          className={cn(BOX_CLASS, lit === at ? GOLD_GLOW_CLASS : BOX_PLAIN_CLASS)}
        />
      ))}
    </div>
  );
}
