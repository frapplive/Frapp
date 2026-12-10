"use client";

import { CircleCheck } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { CHAPTER_PROFILE_WORDS as WORDS } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { cn } from "../ui/cn";
import { Field, TextField } from "../ui/field";

/**
 * The one text field on a settings page that saves on its own (#6033;
 * rulebook § 9, "Settings save on their own"), used by Chapter profile,
 * Roles and permissions, and Members and invites alike: it saves on Enter
 * or on leaving it, once (a second Enter, or the blur after one, while a
 * save is out sends nothing more), with a quiet check at its end once it is
 * stored, and no Save button. Escape puts the stored text back.
 *
 * What is sent is trimmed, and text typed back to what is stored sends
 * nothing. A problem `check` finds is said under the field before anything
 * is sent, and what was typed stays so it can be fixed. A save that fails
 * puts the stored text back and says why under the field. Text typed while
 * a save is out is kept, and saved too: at once when the field has already
 * been left, else on the next Enter or leave.
 *
 * The phone's is `apps/mobile/frapp/settings/chapter-profile-field.tsx`.
 */
export function SavedField({
  label,
  value,
  onSave,
  check,
  required = false,
  accept,
  disabled = false,
  placeholder,
  maxLength,
  inputMode,
  type,
  className,
}: {
  label: string;
  /** What is stored. The field follows it until something is typed. */
  value: string;
  /** Resolves `true` once stored, or the words of the failure. */
  onSave: (next: string) => Promise<true | string>;
  /** What is wrong with what was typed, or `null` when it can be sent. */
  check?: (next: string) => string | null;
  /** A blank field is never sent: leaving it blank puts the stored text back. */
  required?: boolean;
  /** Whether a keystroke's result is taken at all (digits only, say). */
  accept?: (next: string) => boolean;
  disabled?: boolean;
  placeholder?: string;
  maxLength?: number;
  inputMode?: "numeric" | "url" | "text";
  type?: "text" | "url";
  /** The field's width, when it isn't the pane's. */
  className?: string;
}) {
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
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const saving = useRef(false);
  const input = useRef<HTMLInputElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      if (timer.current) clearTimeout(timer.current);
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
    const over = value;
    const result = await onSave(next);
    saving.current = false;
    if (!live.current) return;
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
      setProblem(result);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void commit();
    } else if (event.key === "Escape" && draftRef.current !== null) {
      // Kept from the window: Escape here only puts the stored text back.
      event.preventDefault();
      event.stopPropagation();
      setDraft(null);
      setProblem(null);
    }
  };

  return (
    <Field label={label} error={problem}>
      <div className={cn("fr:relative fr:flex fr:items-center", className)}>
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
            setSaved(false);
            setDraft(next);
          }}
          onBlur={() => void commit()}
          onKeyDown={onKeyDown}
          className="fr:pr-10"
        />
        {saved ? (
          <span
            role="img"
            aria-label={WORDS.saved}
            className="fr:absolute fr:right-3 fr:flex fr:text-ok"
          >
            <CircleCheck aria-hidden="true" className="fr:size-icon" />
          </span>
        ) : null}
      </div>
    </Field>
  );
}

/**
 * What a save on its own resolves to: `true` once it lands, or the failure
 * in plain words: its own reason when it has one (no connection, a refusal
 * the API names), else `failed`.
 */
export async function savedOrSaid(
  send: () => Promise<unknown>,
  failed: string = WORDS.saveFailed,
): Promise<true | string> {
  try {
    await send();
    return true;
  } catch (error) {
    return errorCopy(error, failed);
  }
}
