"use client";

import { useState } from "react";
import { formatWeekdayDay } from "@repo/formatting";
import { EVENT_FORM_WORDS } from "@repo/chat-core/event-form";
import type { EventEditScope } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { RadioGroup, RadioRow } from "@repo/ui/web/radio";

/** The question's own words: Cancel and Save, as the board draws them. */
const SERIES_QUESTION_WORDS = {
  cancel: "Cancel",
  save: "Save",
} as const;

/**
 * "Change which events?" (R15Calendar, "Saving a change to an event that
 * repeats; asked only when the event repeats"). Paul picked two choices on
 * plan 224 (12-08): This event, with its day under it, and All upcoming
 * events, the server's `instance` and `series`; a past meeting is never
 * rewritten, which the second says. Save sends the picked one. The task
 * form asks the same with its own words (`words`).
 */
export function SeriesQuestion({
  open,
  line,
  thisDay,
  onCancel,
  onPick,
  words = {
    title: EVENT_FORM_WORDS.seriesTitle,
    thisOne: EVENT_FORM_WORDS.seriesThis,
    upcoming: EVENT_FORM_WORDS.seriesUpcoming,
    upcomingNote: EVENT_FORM_WORDS.seriesUpcomingNote,
  },
  commit,
  pending = false,
}: {
  open: boolean;
  /** "Chapter repeats every Sunday." */
  line: string;
  /** This one's start, said under This event. */
  thisDay: string;
  onCancel: () => void;
  onPick: (scope: EventEditScope) => void;
  words?: {
    title: string;
    thisOne: string;
    upcoming: string;
    upcomingNote: string;
  };
  /**
   * The button that acts, in place of Save: an event's Delete asks the same
   * question with a red Delete (#7897).
   */
  commit?: { label: string; danger?: boolean };
  /** While the pick is being sent. */
  pending?: boolean;
}) {
  const [scope, setScope] = useState<EventEditScope>("instance");
  return (
    <Dialog
      track="series-question: words title"
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
      title={words.title}
      line={line}
      actions={
        <>
          <Button label={SERIES_QUESTION_WORDS.cancel} onClick={onCancel} />
          <Button
            label={commit?.label ?? SERIES_QUESTION_WORDS.save}
            track="series-question: commit label"
            variant={commit?.danger ? "danger" : "main"}
            pending={pending}
            onClick={() => onPick(scope)}
          />
        </>
      }
    >
      <RadioGroup<EventEditScope>
        label={words.title}
        value={scope}
        onChange={setScope}
      >
        <RadioRow
          value="instance"
          title={words.thisOne}
          meta={formatWeekdayDay(thisDay) ?? undefined}
        />
        <RadioRow
          value="series"
          title={words.upcoming}
          meta={words.upcomingNote || undefined}
        />
      </RadioGroup>
    </Dialog>
  );
}
