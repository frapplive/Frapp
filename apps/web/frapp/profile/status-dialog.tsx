"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useState } from "react";
import {
  codePointLength,
  CUSTOM_STATUS_MAX,
  initialLineDuration,
  LINE_DURATIONS,
  lineProblem,
  lineWrite,
  untilLabel,
  type LineDuration,
} from "@repo/hooks/member-status";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { useOwnStatus } from "../shell/own-status";
import { Button } from "../ui/button";
import { Dialog, DialogCancel } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Picker } from "../ui/picker";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../ui/failure-toast";

/** "Don't clear" is `null`, which a picker value can't be. */
const NEVER = "never";

/**
 * Your own line under your status (R9bStatus's "Set a custom status",
 * R15Profile's status with an end): one line, at most 80 characters, and
 * when it clears. A small dialog of its own, as Discord and Slack do, because
 * a text field inside a menu fights the menu's typeahead and arrow keys.
 * Saving a blank line clears it; so does Clear status.
 */
export function StatusDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return open ? <StatusForm onClose={() => onOpenChange(false)} /> : null;
}

function StatusForm({ onClose }: { onClose: () => void }) {
  const own = useOwnStatus();
  const current = own.own?.line ?? null;
  const [text, setText] = useState(current ?? "");
  const [clearAfter, setClearAfter] = useState<string>(
    () => initialLineDuration(own.own) ?? NEVER,
  );
  // Done writes the pick only once it is touched: an unchanged Done just
  // closes, and never rewrites the stored end time.
  const [touchedClearAfter, setTouchedClearAfter] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<
    (ActionFailure & { of: "done" | "clear" }) | null
  >(null);
  const problem = lineProblem(text, CUSTOM_STATUS_MAX);
  const trimmed = text.trim();
  const changed = trimmed !== (current ?? "").trim() || touchedClearAfter;

  const write = (
    of: "done" | "clear",
    line: string | null,
    endsAt: string | null,
  ) => {
    setSaving(true);
    setFailure(null);
    // A failure stays open on what was typed, so nothing is lost.
    own.setLine(line, endsAt).then(onClose, (error: unknown) => {
      setSaving(false);
      setFailure({
        ...actionFailure(error, failureLine(error, WORDS.statusFailed)),
        of,
      });
    });
  };
  const submit = () => {
    if (problem || saving) return;
    const next = lineWrite({
      current,
      typed: text,
      touchedClearAfter,
      clearAfter: (clearAfter === NEVER ? null : clearAfter) as LineDuration,
      now: new Date(),
    });
    if (!next) {
      onClose();
      return;
    }
    write("done", next.line, next.endsAt);
  };
  // Try again presses what failed again: Done with what is typed by now, or
  // Clear status.
  useFailureToast(failure, {
    track: "status-dialog: not saved",
    retry: () =>
      failure?.of === "clear" ? write("clear", null, null) : submit(),
  });

  const endsAt = own.own?.lineEndsAt ?? null;

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !saving) onClose();
      }}
      changed={changed}
      busy={saving}
      title={WORDS.customStatus}
      line={
        current && endsAt !== null ? untilLabel(endsAt, new Date()) : undefined
      }
      actions={
        <>
          {current ? (
            <Button
              size="small"
              pending={saving}
              onClick={() => write("clear", null, null)}
            >
              {WORDS.clearStatus}
            </Button>
          ) : (
            <DialogCancel size="small" disabled={saving}>
              {WORDS.cancel}
            </DialogCancel>
          )}
          <Button
            size="small"
            variant="main"
            pending={saving}
            unmet={problem}
            onClick={submit}
          >
            {WORDS.done}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="fr:flex fr:flex-col fr:gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label={WORDS.status} error={problem}>
          <TextField
            size="base"
            value={text}
            autoFocus
            autoComplete="off"
            placeholder={WORDS.customStatusPlaceholder}
            onChange={(event) => setText(event.target.value)}
          />
        </Field>
        <p className="fr:-mt-3 fr:mb-0 fr:text-right fr:text-meta fr:tabular-nums fr:text-text-faint">
          {codePointLength(trimmed)}/{CUSTOM_STATUS_MAX}
        </p>
        <Field label={WORDS.clearAfter}>
          <Picker
            label={WORDS.clearAfter}
            value={clearAfter}
            options={LINE_DURATIONS.map(({ duration, label }) => ({
              value: duration ?? NEVER,
              label,
            }))}
            onChange={(next) => {
              setClearAfter(next);
              setTouchedClearAfter(true);
            }}
          />
        </Field>
      </form>
    </Dialog>
  );
}
