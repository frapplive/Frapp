import { useEffect, useRef, useState } from "react";
import { useFailureLine, type FailureToasts } from "./use-failure-line";

const TRACK = "saved-field: not saved";
const SAVED_MS = 2000;

export type SavedTextOptions = {
  /** What is stored. The control follows it until something is typed. */
  value: string;
  /** Resolves `true` once stored, or the words of the failure. */
  onSave: (next: string) => Promise<true | string>;
  /** What is wrong with what was typed, or `null` when it can be sent. */
  check?: (next: string) => string | null;
  /** A blank is never sent: leaving it blank puts the stored text back. */
  required?: boolean;
};

/**
 * The saving every control on a settings page that saves on its own shares,
 * on web and the phone (`SavedField`, `SavedNumberRow`, a plate's fields):
 * what is shown, what went wrong, the quiet check once it landed, and the
 * calls the control's keys make.
 *
 * - `commit` (Enter, or leaving the control) sends what was typed, trimmed
 *   and once. Text that is what is stored already sends nothing.
 * - A `commit` while a save is out waits for it, and is weighed against what
 *   that save stored: typing the old text back is a change, and is sent.
 *   Typing again before the save lands takes the wait back, so half a word
 *   is never sent.
 * - A save that fails puts the stored text back and says why in an error
 *   toast, also when the control has closed since.
 * - A problem `check` finds is said before anything is sent, and what was
 *   typed stays to be corrected.
 */
export function useSavedText(
  toasts: FailureToasts,
  { value, onSave, check, required = false }: SavedTextOptions,
) {
  // `null` follows what is stored; a string is what was typed. A save's
  // answer comes renders later, so it reads the refs.
  const [draft, setDraftState] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const setDraft = (next: string | null) => {
    draftRef.current = next;
    setDraftState(next);
  };
  // What a save stored before the page read it back, shown until `value`
  // moves.
  const [landed, setLanded] = useState<string | null>(null);
  const [read, setRead] = useState(value);
  if (read !== value) {
    setRead(value);
    setLanded(null);
  }
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  const [problem, setProblemState] = useState<string | null>(null);
  const problemRef = useRef<string | null>(null);
  const setProblem = (next: string | null) => {
    problemRef.current = next;
    setProblemState(next);
  };
  const [failure, setFailure] = useState<string | null>(null);
  useFailureLine(toasts, failure, { track: TRACK });
  const [saved, setSaved] = useState(false);
  const sending = useRef(false);
  const waiting = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const sayToast = useRef(toasts.errorToast);
  useEffect(() => {
    sayToast.current = toasts.errorToast;
  }, [toasts.errorToast]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      // Closed on what couldn't be sent: its reason goes with the control.
      if (problemRef.current) {
        sayToast.current({ line: problemRef.current, track: TRACK });
      }
    };
  }, []);

  const stored = landed ?? value;

  // `base` is what is stored as far as this call knows.
  const commit = async (base: string): Promise<void> => {
    const typed = draftRef.current;
    if (typed === null) return;
    if (sending.current) {
      waiting.current = true;
      return;
    }
    const next = typed.trim();
    if (next === base || (required && !next)) {
      setDraft(null);
      setProblem(null);
      return;
    }
    const found = check?.(next) ?? null;
    setProblem(found);
    if (found) return;
    setFailure(null);
    setSaved(false);
    sending.current = true;
    const result = await onSave(next);
    sending.current = false;
    if (!mounted.current) {
      if (result !== true) sayToast.current({ line: result, track: TRACK });
      return;
    }
    const untouched = draftRef.current === typed;
    if (result === true) {
      setLanded(next === valueRef.current ? null : next);
      if (untouched) setDraft(null);
      setSaved(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaved(false), SAVED_MS);
    } else {
      setFailure(result);
      if (untouched) setDraft(null);
    }
    if (waiting.current) {
      waiting.current = false;
      await commit(result === true ? next : base);
    }
  };

  return {
    shown: draft ?? stored,
    problem,
    saved,
    change: (next: string) => {
      waiting.current = false;
      setSaved(false);
      setDraft(next);
    },
    commit: () => void commit(stored),
    /** Escape: puts the stored text back. `false` when nothing was typed. */
    revert: (): boolean => {
      if (draftRef.current === null) return false;
      waiting.current = false;
      setDraft(null);
      setProblem(null);
      return true;
    },
  };
}
