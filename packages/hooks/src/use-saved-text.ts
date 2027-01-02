import { useEffect, useRef, useState } from "react";
import { useFailureLine, type FailureToasts } from "./use-failure-line";

const TRACK = "saved-field: not saved";
const SAVED_MS = 2000;

export type SavedTextOptions = {
  /** What is stored. The control follows it until something is typed. */
  value: string;
  /**
   * Resolves `true` once stored, or the words of the failure. Both are
   * trimmed-and-weighed already: a save that compares `next` with the page's
   * own copy, which can be older than `stored`, drops the old text typed back
   * while the change was still saving.
   */
  onSave: (next: string, stored: string) => Promise<true | string>;
  /**
   * What is wrong with what was typed, over what is stored, or `null` when it
   * can be sent.
   */
  check?: (next: string, stored: string) => string | null;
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
 *   and once. Text that is what is stored already sends nothing. Going away
 *   with the cursor still in the control (Back, a window that closes) is
 *   leaving it too, and no blur says so.
 * - A `commit` while a save is out waits for it, and is weighed against what
 *   that save stored: typing the old text back is a change, and is sent.
 *   Typing again before the save lands takes the wait back, so half a word
 *   is never sent. Closing the control doesn't: what waits still goes.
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
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useFailureLine(toasts, failure, { track: TRACK });
  const [saved, setSaved] = useState(false);
  /** What was typed, as it was sent, while its save is out. */
  const sending = useRef<string | null>(null);
  const waiting = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  // What the newest render handed in, for a save that waited, and for what is
  // said after the control closed.
  const latest = useRef({
    onSave,
    check,
    errorToast: toasts.errorToast,
    leave: () => {},
  });
  const toastLine = (line: string) =>
    latest.current.errorToast({ line, track: TRACK });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      // What can't be sent takes its reason with it.
      latest.current.leave();
    };
  }, []);

  const stored = landed ?? value;

  // `base` is what is stored as far as this call knows. `waited` is one that
  // went in behind a save that was out: it leaves that save's failure said
  // until it lands itself.
  const commit = async (base: string, waited = false): Promise<void> => {
    const typed = draftRef.current;
    if (typed === null) return;
    if (sending.current !== null) {
      waiting.current = typed !== sending.current;
      return;
    }
    const next = typed.trim();
    if (next === base || (required && !next)) {
      setDraft(null);
      setProblem(null);
      return;
    }
    const found = latest.current.check?.(next, base) ?? null;
    setProblem(found);
    if (found) {
      if (!mounted.current) toastLine(found);
      return;
    }
    if (!waited) setFailure(null);
    setSaved(false);
    sending.current = typed;
    const over = valueRef.current;
    const result = await latest.current.onSave(next, base);
    sending.current = null;
    const untouched = draftRef.current === typed;
    if (!mounted.current) {
      if (result !== true) toastLine(result);
    } else if (result === true) {
      // A page that read the save back while it was out shows what was
      // stored ("50"), not what was typed ("050").
      const now = valueRef.current;
      const readBack = now !== over && now !== base;
      setLanded(readBack || next === now ? null : next);
      if (untouched) setDraft(null);
      setFailure(null);
      setSaved(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaved(false), SAVED_MS);
    } else {
      setFailure(result);
      if (untouched) setDraft(null);
    }
    if (waiting.current) {
      waiting.current = false;
      await commit(result === true ? next : base, true);
    }
  };
  useEffect(() => {
    latest.current = {
      onSave,
      check,
      errorToast: toasts.errorToast,
      leave: () => void commit(stored),
    };
  });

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
