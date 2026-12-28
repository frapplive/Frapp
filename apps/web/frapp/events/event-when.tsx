"use client";

import {
  EVENT_FORM_LABELS,
  eventFormTiming,
  withEventFormDate,
  withEventFormEnd,
  withEventFormStart,
  withEventFormTiming,
  type EventFormDraft,
  type EventFormTimes,
} from "@repo/chat-core/event-form";
import type { EventTiming } from "@repo/validation";
import { DateField } from "@repo/ui/web/date-field";
import { Picker } from "@repo/ui/web/picker";
import { TimeField } from "@repo/ui/web/time-field";

/** When's three shapes (#7897), today's editor's. */
const TIMING_OPTIONS: readonly { value: EventTiming; label: string }[] = [
  { value: "timed", label: EVENT_FORM_LABELS.timed },
  { value: "all_day", label: EVENT_FORM_LABELS.allDay },
  { value: "time_tbd", label: EVENT_FORM_LABELS.timeTbd },
];

/** When it starts and ends, on a chapter's event and a council's alike. */
export function EventTimes<Draft extends EventFormTimes>({
  draft,
  update,
}: {
  draft: Draft;
  update: (change: (held: Draft) => Draft) => void;
}) {
  return (
    <>
      <TimeField
        label={EVENT_FORM_LABELS.starts}
        value={draft.startTime || null}
        onChange={(time) => update((held) => withEventFormStart(held, time))}
      />
      <span className="fr:text-label fr:text-text-muted">
        {EVENT_FORM_LABELS.to}
      </span>
      <TimeField
        label={EVENT_FORM_LABELS.ends}
        value={draft.endTime || null}
        anchor={draft.startTime || undefined}
        onChange={(time) => update((held) => withEventFormEnd(held, time))}
      />
    </>
  );
}

/**
 * An event's When: its day, then its times (or an all-day event's last
 * day), then its shape. The one home of When's controls: New event's and
 * Edit's When row, and the event page's when changed in place
 * (`event-head-edit.tsx`).
 */
export function EventWhenControls({
  draft,
  update,
}: {
  draft: EventFormDraft;
  update: (next: EventFormDraft) => void;
}) {
  return (
    <>
      <DateField
        label={EVENT_FORM_LABELS.day}
        value={draft.date || null}
        onChange={(date) => update(withEventFormDate(draft, date))}
      />
      {draft.timeTbd ? null : draft.allDay ? (
        <>
          <span className="fr:text-label fr:text-text-muted">
            {EVENT_FORM_LABELS.to}
          </span>
          <DateField
            label={EVENT_FORM_LABELS.lastDay}
            value={draft.lastDay ?? draft.date ?? null}
            min={draft.date || undefined}
            onChange={(lastDay) =>
              update({
                ...draft,
                lastDay: lastDay === draft.date ? null : lastDay,
              })
            }
          />
        </>
      ) : (
        <EventTimes draft={draft} update={(change) => update(change(draft))} />
      )}
      <Picker<EventTiming>
        label={EVENT_FORM_LABELS.timing}
        value={eventFormTiming(draft)}
        options={TIMING_OPTIONS}
        align="end"
        onChange={(timing) => update(withEventFormTiming(draft, timing))}
      />
    </>
  );
}
