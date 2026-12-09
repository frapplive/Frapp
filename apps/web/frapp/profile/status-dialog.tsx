"use client";

import { useState } from "react";
import {
  codePointLength,
  CUSTOM_STATUS_MAX,
  DEFAULT_LINE_DURATION,
  LINE_DURATIONS,
  lineEndsAt,
  lineProblem,
  untilLabel,
  type LineDuration,
} from "@repo/hooks/member-status";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { useOwnStatus } from "../shell/own-status";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Picker } from "../ui/picker";
import { toast } from "../ui/toast";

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
    DEFAULT_LINE_DURATION ?? NEVER,
  );
  const [saving, setSaving] = useState(false);
  const problem = lineProblem(text, CUSTOM_STATUS_MAX);
  const trimmed = text.trim();

  const write = (line: string | null, endsAt: string | null) => {
    setSaving(true);
    // A failure stays open on what was typed, so nothing is lost.
    own.setLine(line, endsAt).then(onClose, () => {
      setSaving(false);
      toast({ line: WORDS.statusFailed });
    });
  };

  const submit = () => {
    if (problem || saving) return;
    if (!trimmed) {
      write(null, null);
      return;
    }
    const duration = (clearAfter === NEVER ? null : clearAfter) as LineDuration;
    write(trimmed, lineEndsAt(duration, new Date()));
  };

  const endsAt = own.own?.lineEndsAt ?? null;

  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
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
              onClick={() => write(null, null)}
            >
              {WORDS.clearStatus}
            </Button>
          ) : (
            <Button size="small" onClick={onClose}>
              {WORDS.cancel}
            </Button>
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
            onChange={setClearAfter}
          />
        </Field>
      </form>
    </Dialog>
  );
}
