"use client";

import { useRef, useState } from "react";
import { Calendar, Clock } from "lucide-react";
import {
  SCHEDULE_COPY,
  SCHEDULE_MAX_DAYS,
  scheduleAtParts,
  scheduleParts,
  schedulePresets,
  scheduleTimeProblem,
  scheduleTimeWord,
  sendLaterPresets,
} from "@repo/hooks";
import { addIsoDays, localIsoDate } from "@repo/formatting";
import { Button } from "../ui/button";
import { DateField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { Field } from "../ui/field";
import { IconButton } from "../ui/icon-button";
import { Menu, type MenuEntry } from "../ui/menu";
import { TimeField } from "../ui/time-field";

/**
 * Send later (R15Messages): a clock beside Send once there is something to
 * send, whose menu offers three ready times, a line, then "Pick a day and
 * time", as Slack's "Schedule for later" does. The ready times are counted
 * from when the menu opens (`sendLaterPresets`), on the member's own clock.
 *
 * `onPick` schedules what the composer holds for that time: it resolves
 * once it is scheduled, and rejects with why it didn't (`SendLaterRefused`),
 * which the composer says over its box. The custom time's dialog covers
 * that line, so it says the same inside itself, and stays open on a
 * rejection, so a time can be picked again.
 *
 * `offered` is whether the clock shows: the box holds something to send.
 * The dialog outlives it, since a schedule clears the box as it goes.
 */
export function SendLater({
  offered,
  onPick,
}: {
  offered: boolean;
  onPick: (at: Date) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  // "Pick a day and time" opens its dialog once the menu has closed, so
  // the dialog takes the focus rather than the clock getting it back.
  const opening = useRef(false);
  const entries = (): MenuEntry[] => [
    ...sendLaterPresets(new Date()).map((preset): MenuEntry => ({
      label: preset.label,
      icon: <Clock />,
      onSelect: () => void onPick(preset.at).catch(() => undefined),
    })),
    "separator",
    {
      label: SCHEDULE_COPY.pickDayAndTime,
      icon: <Calendar />,
      onSelect: () => {
        opening.current = true;
      },
    },
  ];
  return (
    <>
      {offered ? (
        <Menu
          open={open}
          onOpenChange={setOpen}
          side="top"
          align="end"
          label={SCHEDULE_COPY.sendLater}
          entries={entries}
          onCloseAutoFocus={(event) => {
            if (!opening.current) return;
            opening.current = false;
            event.preventDefault();
            setPicking(true);
          }}
          trigger={
            <IconButton label={SCHEDULE_COPY.sendLater}>
              <Clock aria-hidden="true" />
            </IconButton>
          }
        />
      ) : null}
      <Dialog
        open={picking}
        onOpenChange={setPicking}
        title={SCHEDULE_COPY.scheduleMessage}
        line={SCHEDULE_COPY.onYourClock}
      >
        {/* Mounted while open, so each opening starts at tomorrow's 9. */}
        {picking ? (
          <PickTime onPick={onPick} onClose={() => setPicking(false)} />
        ) : null}
      </Dialog>
    </>
  );
}

/** A day and a time, and Schedule once together they are a time it takes. */
function PickTime({
  onPick,
  onClose,
}: {
  onPick: (at: Date) => Promise<void>;
  onClose: () => void;
}) {
  const [initial] = useState(() => {
    const today = localIsoDate(new Date());
    return {
      parts: scheduleParts(schedulePresets(new Date())[0]!.at),
      first: today,
      last: addIsoDays(today, SCHEDULE_MAX_DAYS),
    };
  });
  const [date, setDate] = useState(initial.parts.date);
  const [time, setTime] = useState(initial.parts.time);
  const [busy, setBusy] = useState(false);
  // Why the last Schedule didn't go, said here over the composer's line,
  // which the dialog covers.
  const [refused, setRefused] = useState<string | null>(null);
  const at = scheduleAtParts(date, time);
  const problem = scheduleTimeProblem(at, new Date());
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (problem || busy) return;
        setBusy(true);
        setRefused(null);
        void onPick(at)
          .then(onClose)
          .catch((error: unknown) =>
            setRefused(
              error instanceof Error && error.message
                ? error.message
                : SCHEDULE_COPY.failed,
            ),
          )
          .finally(() => setBusy(false));
      }}
    >
      <div className="fr:flex fr:gap-3">
        <Field label={SCHEDULE_COPY.date} className="fr:flex-1">
          <DateField
            value={date || null}
            onChange={setDate}
            min={initial.first}
            max={initial.last}
          />
        </Field>
        <Field
          label={SCHEDULE_COPY.time}
          className="fr:flex-1"
          error={date && time ? problem : null}
        >
          <TimeField value={time || null} onChange={setTime} anchor="09:00" />
        </Field>
      </div>
      {refused ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
          {refused}
        </p>
      ) : null}
      <div className="fr:flex fr:justify-end fr:gap-2">
        <Button type="button" variant="quiet" onClick={onClose}>
          {SCHEDULE_COPY.cancel}
        </Button>
        <Button
          type="submit"
          variant="main"
          pending={busy}
          unmet={problem ? scheduleTimeWord(at, new Date()) : null}
        >
          {SCHEDULE_COPY.schedule}
        </Button>
      </div>
    </form>
  );
}
