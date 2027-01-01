import { useState } from "react";
import { failureLine } from "./error-copy";
import {
  codePointLength,
  CUSTOM_STATUS_MAX,
  initialLineDuration,
  LINE_DURATIONS,
  lineProblem,
  lineWrite,
  type LineDuration,
} from "./member-status";
import type { ownStatusControls } from "./own-status-controls";
import { OWN_PROFILE_WORDS } from "./own-profile";
import {
  actionFailure,
  type ActionFailure,
  type SaysToasts,
} from "./use-failure-line";
import { useOneSend } from "./use-one-send";

/** No end time is `null`, which a picker's value can't be. */
export const NEVER = "never";

type ClearAfter = NonNullable<LineDuration> | typeof NEVER;

/** When your own line clears, as a picker takes it. */
export const CLEAR_AFTER_CHOICES: { value: ClearAfter; label: string }[] =
  LINE_DURATIONS.map(({ duration, label }) => ({
    value: duration ?? NEVER,
    label,
  }));

/**
 * Your own line under your status, and when it clears (web's status dialog,
 * the phone's status sheet). Done writes only what changed and is sent once
 * however fast it is pressed; a blank line clears. A failure stays open on
 * what was typed (`failure`, for the toast), and `retry` presses what failed
 * again. Mounted once per opening.
 */
export function useCustomStatusForm({
  own,
  onClose,
  errorToast,
}: {
  /** The app's `useOwnStatus()`. */
  own: Pick<ReturnType<typeof ownStatusControls>, "own" | "setLine">;
  onClose: () => void;
  errorToast: SaysToasts["errorToast"];
}) {
  // As it stood when the form opened: a save shows its line everywhere before
  // the server answers, and what Cancel and Clear status offer must not swap
  // under the press while it is out.
  const [opened] = useState(own.own);
  const current = opened?.line ?? null;
  const [text, setText] = useState(current ?? "");
  const [clearAfter, setClearAfter] = useState<ClearAfter>(
    () => initialLineDuration(opened) ?? NEVER,
  );
  // Done writes the pick only once it is touched: an unchanged Done just
  // closes, and never rewrites the stored end time.
  const [touchedClearAfter, setTouchedClearAfter] = useState(false);
  const [failure, setFailure] = useState<
    (ActionFailure & { again: "save" | "clear" }) | null
  >(null);
  const { pending, send } = useOneSend();
  const problem = lineProblem(text, CUSTOM_STATUS_MAX);
  const trimmed = text.trim();

  const write = (
    again: "save" | "clear",
    line: string | null,
    endsAt: string | null,
  ) => {
    setFailure(null);
    void send(() => own.setLine(line, endsAt), {
      done: (_saved, open) => {
        if (open) onClose();
      },
      failed: (error, open) => {
        const said = failureLine(error, OWN_PROFILE_WORDS.statusFailed);
        if (open) setFailure({ ...actionFailure(error, said), again });
        else errorToast({ line: said, track: "custom status: not saved" });
      },
    });
  };
  const save = () => {
    if (problem) return;
    const next = lineWrite({
      current,
      typed: text,
      touchedClearAfter,
      clearAfter: clearAfter === NEVER ? null : clearAfter,
      now: new Date(),
    });
    if (next) write("save", next.line, next.endsAt);
    else onClose();
  };
  const clear = () => write("clear", null, null);

  return {
    /** The line as it was when this opened, or `null`, and when it clears. */
    current,
    endsAt: opened?.lineEndsAt ?? null,
    text,
    setText,
    /** How much of the line is used: "12/80". */
    count: `${codePointLength(trimmed)}/${CUSTOM_STATUS_MAX}`,
    clearAfter,
    setClearAfter: (next: ClearAfter) => {
      setClearAfter(next);
      setTouchedClearAfter(true);
    },
    /** Why the line can't be saved as typed. */
    problem,
    /** Closing would lose something. */
    changed: trimmed !== (current ?? "").trim() || touchedClearAfter,
    pending,
    failure,
    save,
    clear,
    /** Try again: what is typed by now, or Clear status. */
    retry: () => (failure?.again === "clear" ? clear() : save()),
  };
}
