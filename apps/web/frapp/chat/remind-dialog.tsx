"use client";

import { useState } from "react";
import { localIsoDate } from "@repo/formatting";
import {
  customReminderProblem,
  MESSAGE_REMINDER_MAX_AHEAD_DAYS,
} from "@repo/hooks/use-message-reminders";
import { CONTROL_WORDS, REMINDER_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { DateField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { Field } from "../ui/field";
import { TimeField } from "../ui/time-field";

/** The day `days` after `now`, as the date field reads one. */
function dayFrom(now: Date, days: number): string {
  return localIsoDate(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + days),
  );
}

/** A picked day and time as an instant in the member's own time zone. */
export function reminderInstant(day: string, time: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(
    `${day}T${time}`,
  );
  if (!match) return null;
  const [, year, month, date, hours, minutes] = match.map(Number) as number[];
  const at = new Date(year!, month! - 1, date!, hours!, minutes!);
  return Number.isNaN(at.getTime()) ? null : at;
}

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
  const [day, setDay] = useState<string | null>(() => dayFrom(opened, 1));
  const [time, setTime] = useState<string | null>("09:00");
  const [problem, setProblem] = useState<string | null>(null);
  const set = () => {
    const at = day && time ? reminderInstant(day, time) : null;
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
            min={dayFrom(opened, 0)}
            max={dayFrom(opened, MESSAGE_REMINDER_MAX_AHEAD_DAYS)}
            onChange={(next) => {
              setProblem(null);
              setDay(next || null);
            }}
          />
        </Field>
        <Field label={REMINDER_WORDS.time}>
          <TimeField
            value={time}
            anchor={time ?? "09:00"}
            onChange={(next) => {
              setProblem(null);
              setTime(next || null);
            }}
          />
        </Field>
      </div>
      <div className="fr:flex fr:justify-end fr:gap-2">
        <Button variant="quiet" onClick={onClose}>
          {CONTROL_WORDS.cancel}
        </Button>
        <Button
          type="submit"
          variant="main"
          unmet={day && time ? null : REMINDER_WORDS.needsBoth}
        >
          {REMINDER_WORDS.set}
        </Button>
      </div>
    </form>
  );
}
