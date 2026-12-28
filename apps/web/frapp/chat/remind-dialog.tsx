"use client";

import { useState } from "react";
import { addIsoDays, localIsoDate } from "@repo/formatting";
import {
  customReminderProblem,
  MESSAGE_REMINDER_MAX_AHEAD_DAYS,
  REMINDER_MORNING_TIME,
  reminderEntryToDate,
} from "@repo/hooks/use-message-reminders";
import { CONTROL_WORDS, REMINDER_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { DateField } from "@repo/ui/web/date-field";
import { Dialog } from "@repo/ui/web/dialog";
import { Field } from "@repo/ui/web/field";
import { TimeField } from "@repo/ui/web/time-field";

/**
 * Remind me, at a day and time of your own (R6Menu's "Pick a day and
 * time"): a short dialog with the two pickers. It opens on tomorrow at 9:00
 * AM, where the Tomorrow preset lands. A time that has passed, or one more
 * than a year out, is said under the fields when Set is pressed, in today's
 * words (`customReminderProblem`).
 */
export function RemindDialog({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (at: Date) => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={REMINDER_WORDS.title}
    >
      {/* Mounted while open, so each opening starts from tomorrow morning. */}
      {open ? <RemindForm onClose={onClose} onPick={onPick} /> : null}
    </Dialog>
  );
}

function RemindForm({
  onClose,
  onPick,
}: {
  onClose: () => void;
  onPick: (at: Date) => void;
}) {
  const [opened] = useState(() => new Date());
  const [day, setDay] = useState<string | null>(() =>
    addIsoDays(localIsoDate(opened), 1),
  );
  const [time, setTime] = useState<string | null>(REMINDER_MORNING_TIME);
  const [problem, setProblem] = useState<string | null>(null);
  const set = () => {
    const at = day && time ? reminderEntryToDate(`${day}T${time}`) : null;
    if (!at) return;
    const found = customReminderProblem(at, new Date());
    if (found) setProblem(found);
    else onPick(at);
  };
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        set();
      }}
    >
      <div className="fr:flex fr:flex-wrap fr:gap-4">
        <Field label={REMINDER_WORDS.day} error={problem}>
          <DateField
            value={day}
            min={localIsoDate(opened)}
            max={addIsoDays(
              localIsoDate(opened),
              MESSAGE_REMINDER_MAX_AHEAD_DAYS,
            )}
            onChange={(next) => {
              setProblem(null);
              setDay(next || null);
            }}
          />
        </Field>
        <Field label={REMINDER_WORDS.time}>
          <TimeField
            value={time}
            anchor={time ?? REMINDER_MORNING_TIME}
            onChange={(next) => {
              setProblem(null);
              setTime(next || null);
            }}
          />
        </Field>
      </div>
      <div className="fr:flex fr:justify-end fr:gap-2">
        <Button
          label={CONTROL_WORDS.cancel}
          variant="quiet"
          onClick={onClose}
        />
        <Button
          label={REMINDER_WORDS.set}
          type="submit"
          variant="main"
          unmet={day && time ? null : REMINDER_WORDS.needsBoth}
        />
      </div>
    </form>
  );
}
