import { useState } from "react";
import { formatWeekdayDay } from "@repo/formatting";
import {
  EVENT_FORM_LABELS,
  EVENT_FORM_WORDS,
} from "@repo/chat-core/event-form";
import { CONTROL_WORDS, type EventEditScope } from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { RadioGroup, RadioRow } from "../ui/row";

/**
 * "Change which events?" on the phone (R15Calendar, "Saving a change to an
 * event that repeats"), web's `calendar/series-question.tsx`: This event,
 * with its day under it, and All upcoming events, the server's `instance`
 * and `series`, then Cancel and Save. The task form asks the same with its
 * own words (`words`).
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
  /** In place of Save: an event's Delete asks with a red Delete (#7897). */
  commit?: { label: string; danger?: boolean };
  /** While the pick is being sent. */
  pending?: boolean;
}) {
  const [scope, setScope] = useState<EventEditScope>("instance");
  return (
    <Dialog
      track="series-question: words title"
      open={open}
      title={words.title}
      line={line}
      onClose={onCancel}
      actions={
        <>
          <Button size="base" label={CONTROL_WORDS.cancel} onPress={onCancel} />
          <Button
            track="series-question: commit label"
            variant={commit?.danger ? "danger" : "main"}
            size="base"
            label={commit?.label ?? EVENT_FORM_LABELS.save}
            pending={pending}
            onPress={() => onPick(scope)}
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
