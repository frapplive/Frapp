import type { AiSuggestion } from "@repo/hooks";
import { proposedRepeatDraft } from "@repo/validation";
import { emptyEventDraft, type NewEventDraft } from "@/lib/events/create-event";

type ProposedEvent = NonNullable<AiSuggestion["new_event"]>;

/**
 * The New event form, filled in from an event Ask proposed (#5117): the
 * card's Edit opens the ordinary form on it, so attendance by role, a longer
 * end, notes, a repeat and everything else the card does not show are
 * changed where an officer already changes them. Who the card invites
 * arrives as the form's own Who's coming draft. What the card left unsaid
 * keeps the form's own default (points the card could not fill, #5148, take
 * the form's default amount). Every field is the officer's to change, and
 * Create in the form is the confirm.
 */
export function proposedEventTemplate(event: ProposedEvent): NewEventDraft {
  const empty = emptyEventDraft();
  // A dated proposal (#6099) opens on its days: the form reads a dated
  // draft's day from `start`'s local day, never its stored midnight.
  const dated =
    event.timing && event.timing !== "timed" && event.start_date
      ? event.timing
      : null;
  const start = dated
    ? new Date(`${event.start_date}T00:00:00`)
    : new Date(event.start_time);
  const end = dated ? null : new Date(event.end_time);
  return {
    ...empty,
    name: event.name,
    start: Number.isNaN(start.getTime()) ? null : start,
    end: end === null || Number.isNaN(end.getTime()) ? null : end,
    timing: dated ?? "timed",
    lastDay:
      dated === "all_day" &&
      event.end_date &&
      event.end_date !== event.start_date
        ? event.end_date
        : null,
    tentative: event.is_tentative === true,
    location: event.location ?? "",
    pointsInput:
      event.point_value === null
        ? empty.pointsInput
        : String(event.point_value),
    // Who the card invites (#5853); a card from before invite lists
    // invites everyone as is_mandatory says.
    attendance: event.attendance
      ? {
          // On the calendar only (#6099).
          ...(event.attendance.calendarOnly ? { calendarOnly: true } : {}),
          everyone: event.attendance.everyone,
          roles: { ...event.attendance.roles },
          // People named one by one (#6304), so Edit never invites someone
          // the card left out.
          people: { ...(event.attendance.people ?? {}) },
        }
      : {
          everyone: event.is_mandatory ? "required" : "optional",
          roles: {},
        },
    repeat: proposedRepeatDraft(event.recurrence_rule),
    description: event.description ?? "",
    // The type the card matched (#5148), as Confirm would make it.
    eventTypeId: event.event_type_id ?? null,
    // Every row shows at rest (#5561), who's coming and the repeat
    // included, so nothing the card didn't show is saved unseen.
    openRow: null,
  };
}
