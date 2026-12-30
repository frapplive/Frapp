"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { CHAPTER_PROFILE_WORDS as WORDS } from "@repo/hooks";
import { LOCKED_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextField } from "@repo/ui/web/field";
import { InPlaceField } from "../ui/in-place";
import { LockedValue, useLock } from "@repo/ui/web/locked";
import { LockMark } from "@repo/ui/web/word-mark";
import { NumberField } from "@repo/ui/web/number-field";
import { PLATE_INK_CLASSES, useOnPlate } from "@repo/ui/web/stands-on";
import { PaperField } from "@repo/ui/web/paper-field";
import { Row, type RowSize } from "@repo/ui/web/row";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast } from "@repo/ui/web/toast";

const NOT_SAVED = "saved-field: not saved";

type SavedTextOptions = {
  /** What is stored. The control follows it until something is typed. */
  value: string;
  /** Resolves `true` once stored, or the words of the failure. */
  onSave: (next: string) => Promise<true | string>;
  /** What is wrong with what was typed, or `null` when it can be sent. */
  check?: (next: string) => string | null;
  /** A blank control is never sent: leaving it blank puts the stored text back. */
  required?: boolean;
};

/**
 * The saving every control on a settings page that saves on its own shares
 * (`SavedField`, `SavedNumberRow`; #7573 moved it out of `SavedField` so the
 * two can't fork): what is shown, what went wrong, the quiet check once it
 * landed, and the commit and revert the control's keys call.
 */
function useSavedText<Box extends HTMLElement = HTMLInputElement>({
  value,
  onSave,
  check,
  required = false,
}: SavedTextOptions) {
  // `null` follows what is stored; a string is what was typed. The ref is
  // what a save's answer reads, since the answer comes after renders.
  const [draft, setDraftState] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const setDraft = (next: string | null) => {
    draftRef.current = next;
    setDraftState(next);
  };
  // A save that landed before the page read it back: shown until `value`
  // moves off what it was when the save went out.
  const [landed, setLanded] = useState<{ text: string; over: string } | null>(
    null,
  );
  const [problem, setProblemState] = useState<string | null>(null);
  const problemRef = useRef<string | null>(null);
  const setProblem = (next: string | null) => {
    problemRef.current = next;
    setProblemState(next);
  };
  const [failure, setFailure] = useState<string | null>(null);
  useFailureToast(failure, { track: NOT_SAVED });
  const [saved, setSaved] = useState(false);
  const saving = useRef(false);
  const input = useRef<Box | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      if (timer.current) clearTimeout(timer.current);
      // Closed on what couldn't be sent: its reason goes with the control.
      if (problemRef.current) {
        errorToast({ line: problemRef.current, track: NOT_SAVED });
      }
    };
  }, []);

  const stored = landed && landed.over === value ? landed.text : value;
  const shown = draft ?? stored;

  const commit = async (): Promise<void> => {
    const typed = draftRef.current;
    if (typed === null || saving.current) return;
    const next = typed.trim();
    if (next === stored || (required && !next)) {
      setDraft(null);
      setProblem(null);
      return;
    }
    const found = check?.(next) ?? null;
    if (found) {
      setProblem(found);
      return;
    }
    saving.current = true;
    setProblem(null);
    setFailure(null);
    const over = value;
    const result = await onSave(next);
    saving.current = false;
    if (!live.current) {
      if (result !== true) errorToast({ line: result, track: NOT_SAVED });
      return;
    }
    // Whatever was typed while the save was out is kept.
    const untouched = draftRef.current === typed;
    if (result === true) {
      setLanded({ text: next, over });
      if (untouched || draftRef.current === next) setDraft(null);
      setSaved(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaved(false), 2000);
      // Left while the save was out: what was typed since goes now.
      if (!untouched && document.activeElement !== input.current) {
        void commit();
      }
    } else {
      if (untouched) setDraft(null);
      setFailure(result);
    }
  };

  return {
    input,
    shown,
    problem,
    saved,
    change: (next: string) => {
      setSaved(false);
      setDraft(next);
    },
    commit: () => void commit(),
    /** Escape: puts the stored text back. `false` when nothing was typed. */
    revert: (): boolean => {
      if (draftRef.current === null) return false;
      setDraft(null);
      setProblem(null);
      return true;
    },
  };
}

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
 * used by Chapter profile,
 * Roles and permissions, and Members and invites alike: it saves on Enter
 * or on leaving it, once (a second Enter, or the blur after one, while a
 * save is out sends nothing more), with a quiet check at its end once it is
 * stored, and no Save button. Escape puts the stored text back.
 *
 * What is sent is trimmed, and text typed back to what is stored sends
 * nothing. A problem `check` finds is said under the field before anything
 * is sent, and what was typed stays so it can be fixed. A save that fails
 * puts the stored text back and says why in an error toast, also when the
 * field has closed since, as a popover's does. Text typed while
 * a save is out is kept, and saved too: at once when the field has already
 * been left, else on the next Enter or leave.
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
  const { input, shown, problem, saved, change, commit, revert } = useSavedText(
    { value, onSave, check, required },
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
            ref={input}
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
  const { input, shown, saved, change, commit, revert } =
    useSavedText<HTMLTextAreaElement>({ value, onSave, required });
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
          ref={input}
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
  const { input, shown, problem, saved, change, commit, revert } = useSavedText(
    { value, onSave, check, required },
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
            ref={input}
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
