"use client";

import { useId, type KeyboardEvent, type ReactNode } from "react";
import {
  CHAPTER_PROFILE_WORDS as WORDS,
  useSavedText,
  type SavedTextOptions,
} from "@repo/hooks";
import { LOCKED_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { Field, TextField } from "@repo/ui/web/field";
import { InPlaceField } from "../ui/in-place";
import { LockedValue, useLock } from "@repo/ui/web/locked";
import { LockMark } from "@repo/ui/web/word-mark";
import { NumberField } from "@repo/ui/web/number-field";
import { PLATE_INK_CLASSES, useOnPlate } from "@repo/ui/web/stands-on";
import { PaperField } from "@repo/ui/web/paper-field";
import { Row, type RowSize } from "@repo/ui/web/row";
import { Symbol } from "@repo/ui/web/symbol";
import { dismissToast, errorToast } from "@repo/ui/web/toast";

const TOASTS = { errorToast, dismissToast };

/** The quiet check a control shows once its save landed. */
function SavedMark({ className }: { className?: string }) {
  const plate = useOnPlate();
  return (
    <span
      role="img"
      aria-label={WORDS.saved}
      className={cn(
        "fr:flex",
        plate ? PLATE_INK_CLASSES[plate] : "fr:text-ok",
        className,
      )}
    >
      <Symbol name="done" size="regular" />
    </span>
  );
}

/**
 * The one text field on a settings page that saves on its own (#6033),
 * used by Chapter profile, Roles and permissions, and Members and invites
 * alike, by the rules of `useSavedText`: Enter or leaving it saves, with a
 * quiet check at its end once it is stored, and no Save button. Escape puts
 * the stored text back.
 *
 * A number is a `SavedNumberRow` instead (#7573), which saves the same way.
 *
 * The phone's is `apps/mobile/frapp/settings/saved-field.tsx`.
 */
export function SavedField({
  label,
  value,
  onSave,
  check,
  required = false,
  accept,
  disabled = false,
  locked,
  placeholder,
  maxLength,
  inputMode,
  type,
  className,
}: SavedTextOptions & {
  label: string;
  /** Whether a keystroke's result is taken at all. */
  accept?: (next: string) => boolean;
  /** A moment it can't be typed in (offline, a save out). */
  disabled?: boolean;
  /**
   * The viewer can't change it: the reason, or `true` for the plain one.
   * It is then a fact, the value in words with a lock, never a greyed field.
   */
  locked?: string | boolean | null;
  placeholder?: string;
  maxLength?: number;
  inputMode?: "numeric" | "url" | "text";
  type?: "text" | "url";
  /** The field's width, when it isn't the pane's. */
  className?: string;
}) {
  const { shown, problem, saved, change, commit, revert } = useSavedText(
    TOASTS,
    {
      value,
      onSave,
      check,
      required,
    },
  );

  const lock = useLock(locked);
  if (lock) {
    return (
      <Field label={label}>
        <LockedValue why={typeof lock === "string" ? lock : null} tone="body">
          {value.trim() || LOCKED_WORDS.notSet}
        </LockedValue>
      </Field>
    );
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape" && revert()) {
      // Kept from the window: Escape here only puts the stored text back.
      event.preventDefault();
      event.stopPropagation();
    }
  };

  return (
    <Field label={label} error={problem}>
      <div className={cn("fr:relative fr:flex fr:items-center", className)}>
        <div className="fr:min-w-0 fr:flex-1 fr:[&_input]:pr-10">
          <TextField
            value={shown}
            type={type}
            inputMode={inputMode}
            maxLength={maxLength}
            placeholder={placeholder}
            disabled={disabled}
            onChange={(event) => {
              const next = event.target.value;
              if (accept && !accept(next)) return;
              change(next);
            }}
            onBlur={commit}
            onKeyDown={onKeyDown}
          />
        </div>
        {saved ? <SavedMark className="fr:absolute fr:right-3" /> : null}
      </div>
    </Field>
  );
}

/**
 * `SavedField` on a plate: the words are typed over where they stand, in
 * their own dress (`at`). The check's room is held at the end `checkAt`
 * names, so the words never move for it.
 */
export function SavedOnPlate({
  at: atClass,
  checkAt = "start",
  label,
  value,
  onSave,
  required = false,
  disabled = false,
  locked,
  placeholder,
  maxLength,
  inputMode,
}: Omit<SavedTextOptions, "check"> & {
  at: string;
  /** The side its words don't stand at. */
  checkAt?: "start" | "end";
  label: string;
  disabled?: boolean;
  locked?: string | boolean | null;
  /** What to add while there is nothing: "Add a link". */
  placeholder?: string;
  maxLength?: number;
  inputMode?: "url" | "text";
}) {
  const { shown, saved, change, commit, revert } = useSavedText(TOASTS, {
    value,
    onSave,
    required,
  });
  const on = useOnPlate() === "day" ? "end" : "ticket";
  const lock = useLock(locked);
  if (lock) {
    return (
      <span className="fr:flex fr:min-w-0 fr:flex-1 fr:items-center fr:gap-2">
        <span className={cn(atClass, "fr:flex-1")}>
          {value.trim() || LOCKED_WORDS.notSet}
        </span>
        <LockMark why={typeof lock === "string" ? lock : null} />
      </span>
    );
  }
  const check = (
    <span className="fr:size-icon fr:shrink-0 fr:self-center">
      {saved ? <SavedMark /> : null}
    </span>
  );
  return (
    <InPlaceField on={on}>
      {checkAt === "start" ? check : null}
      <span
        className={cn(
          "fr:min-w-0 fr:flex-1",
          disabled ? "fr:opacity-disabled" : "",
        )}
      >
        <PaperField
          at={atClass}
          on={on}
          label={label}
          placeholder={placeholder}
          value={shown}
          maxLength={maxLength}
          inputMode={inputMode}
          disabled={disabled}
          onChange={change}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              commit();
            } else if (event.key === "Escape" && revert()) {
              // Kept from the window, as `SavedField`'s is.
              event.preventDefault();
              event.stopPropagation();
            }
          }}
        />
      </span>
      {checkAt === "end" ? check : null}
    </InPlaceField>
  );
}

/**
 * A number on a settings page, as R12Chapter draws one (#7573): the row's
 * title says what it is, its one muted line what it does, and the number
 * sits at the row's end in a `NumberField` with its unit. It saves on its
 * own as `SavedField` does (Enter or leaving it, a quiet check, Escape puts
 * it back), and what went wrong takes the muted line's place, in red.
 *
 * Without `onSave` the row only reads: the number as words at its end.
 */
export function SavedNumberRow({
  title,
  meta,
  value,
  unit,
  min,
  max,
  placeholder,
  disabled = false,
  locked,
  check,
  required,
  onSave,
  trailing,
  size = "base",
  setting,
}: Partial<Pick<SavedTextOptions, "check" | "required">> & {
  /** What the number is: "Needs follow-up after". It names the box too. */
  title: string;
  /** One line on what it does. */
  meta?: string;
  value: string;
  unit?: string;
  min?: number;
  max?: number;
  /** What a blank box means: "No limit". */
  placeholder?: string;
  /** A moment it can't be typed in (offline, a save out). */
  disabled?: boolean;
  /** The viewer can't change it: the reason, or `true` for the plain one. */
  locked?: string | boolean | null;
  onSave: (next: string) => Promise<true | string>;
  /** One more control after the number (remove this role's goal). */
  trailing?: ReactNode;
  /** `compact` in a group of compact rows, with the dense row's box. */
  size?: RowSize;
  /** The Settings entry the row draws (`Row`'s `setting`, #7900). */
  setting?: string;
}) {
  const { shown, problem, saved, change, commit, revert } = useSavedText(
    TOASTS,
    {
      value,
      onSave,
      check,
      required,
    },
  );
  const errorId = useId();
  const lock = useLock(locked);
  if (lock) {
    const words = value.trim()
      ? unit
        ? // "50%", and "7 days".
          `${value.trim()}${unit === "%" ? "" : " "}${unit}`
        : value.trim()
      : (placeholder ?? LOCKED_WORDS.notSet);
    return (
      <Row
        setting={setting}
        title={title}
        size={size}
        wrap="whole"
        meta={meta}
        trailing={
          <LockedValue why={typeof lock === "string" ? lock : null}>
            {words}
          </LockedValue>
        }
      />
    );
  }
  return (
    <Row
      setting={setting}
      title={title}
      size={size}
      wrap="whole"
      meta={
        // Polite, and on the page before an error is (#6682), so a screen
        // reader hears the error once as it appears.
        <span aria-live="polite">
          {problem ? (
            <span id={errorId} className="fr:text-bad">
              {problem}
            </span>
          ) : (
            meta
          )}
        </span>
      }
      trailing={
        <>
          {saved ? <SavedMark /> : null}
          <NumberField
            label={title}
            size={size === "compact" ? "chip" : "small"}
            value={shown}
            unit={unit}
            min={min}
            max={max}
            placeholder={placeholder}
            disabled={disabled}
            invalid={Boolean(problem)}
            aria-describedby={problem ? errorId : undefined}
            onChange={change}
            onCommit={commit}
            onRevert={revert}
          />
          {trailing}
        </>
      }
    />
  );
}
