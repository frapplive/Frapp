import { Injectable } from '@nestjs/common';
import {
  EVENT_AGENDA_ITEM_MAX,
  EVENT_DESCRIPTION_MAX_LENGTH,
  EVENT_LOCATION_MAX_LENGTH,
  EVENT_NAME_MAX_LENGTH,
  EVENT_NOTES_MAX_LENGTH,
  normalizeAgendaText,
} from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import type { Event } from '#domain/entities/event.entity';
import {
  localDateIn,
  parseLocalDate,
  parseLocalTime,
  zonedTimeToUtc,
} from '#domain/utils/zoned-time';
import {
  AGENDA_EVENT_CHOICES_MAX,
  AGENDA_ITEMS_CARD_MAX,
  editedEventRef,
  notesWith,
  type EventChange,
  type EventChangeSuggestionPayload,
} from '../ai-suggestion-event-edit-kinds';
import { findEvent } from '../ask/agent/tools-chapter/event-lines';
import { EventService } from '../event.service';
import type { ActEventEditPlan, ActPlan } from './act-prompt';
import type { ActDraft, ActTool, ActToolContext } from './act-tool';

/**
 * Ask's edits to events already on the calendar (#7997). Each finds the
 * event the model named on the member's own calendar (`findEvent`, the read
 * `open_event` uses), so an event the member cannot read is never found,
 * and drafts a card; the change is made only on Confirm
 * (`ai-suggestion-event-edit-kinds.ts`).
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function clean(value: string | null | undefined, max: number): string | null {
  const flat = (value ?? '').replace(/[ \t]+/g, ' ').trim();
  if (!flat) return null;
  return flat.length > max ? flat.slice(0, max).trimEnd() : flat;
}

/** Each event the plan names, found on the member's calendar, once. */
async function eventsNamed(
  events: EventService,
  edit: ActEventEditPlan,
  context: ActToolContext,
): Promise<Event[]> {
  const found: Event[] = [];
  for (const named of edit.events.slice(0, AGENDA_EVENT_CHOICES_MAX * 2)) {
    const name = clean(named.name, EVENT_NAME_MAX_LENGTH) ?? '';
    const on = parseLocalDate(named.on) ? named.on : '';
    if (!name && !on) continue;
    const hit = await findEvent(
      events,
      { event: name, on },
      context,
      'upcoming',
    );
    // Several differently named events fit: each is one it could be.
    for (const event of hit.event ? [hit.event] : hit.others) {
      if (!found.some((seen) => seen.id === event.id)) found.push(event);
    }
  }
  return found;
}

function isOver(event: Event, now: Date): boolean {
  return Date.parse(event.end_time) < now.getTime();
}

/** Items for an event's agenda: the events it could be, not yet over. */
@Injectable()
export class AddAgendaItemsActTool implements ActTool {
  readonly name = 'add_agenda_items';
  readonly description =
    "Add items to an existing event's agenda, for the member to confirm.";
  // The agenda route's own rule (#7689): anyone who can read the event.
  readonly permission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'events';
  readonly effect = 'propose' as const;
  readonly kind = 'agenda_items' as const;
  readonly loopOnly = true as const;

  constructor(private readonly events: EventService) {}

  async draft(plan: ActPlan, context: ActToolContext): Promise<ActDraft> {
    const edit = plan.event_edit;
    if (!edit) return { status: 'unclear', missing: 'request' };
    const items: string[] = [];
    for (const raw of edit.items) {
      const item = normalizeAgendaText(raw).slice(0, EVENT_AGENDA_ITEM_MAX);
      if (item && !items.includes(item)) items.push(item);
    }
    if (items.length === 0) return { status: 'unclear', missing: 'title' };
    if (items.length > AGENDA_ITEMS_CARD_MAX) {
      return { status: 'unclear', missing: 'request' };
    }
    // An event that is over takes no more items (`event.agenda_over`), so
    // it is never offered, even when the model named it first.
    const events = (await eventsNamed(this.events, edit, context))
      .filter((event) => !isOver(event, context.now))
      .slice(0, AGENDA_EVENT_CHOICES_MAX);
    if (events.length === 0) return { status: 'unclear', missing: 'event' };
    const refs = events.map(editedEventRef);
    return {
      status: 'draft',
      payload: { items, events: refs, event_id: refs[0].id },
      notes: [],
    };
  }
}

/** A new start and end for a timed event, or null when the plan moves none. */
function movedTimes(
  event: Event,
  edit: ActEventEditPlan,
  timeZone: string,
): { start: string; end: string } | 'invalid' | null {
  if (!edit.date && !edit.start_time && !edit.end_time) return null;
  if (event.timing !== 'timed') return 'invalid';
  const start = new Date(event.start_time);
  const end = new Date(event.end_time);
  const day = edit.date ?? localDateIn(start, timeZone);
  const clock = (at: Date) =>
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(at);
  if (
    !parseLocalDate(day) ||
    (edit.start_time && !parseLocalTime(edit.start_time)) ||
    (edit.end_time && !parseLocalTime(edit.end_time))
  ) {
    return 'invalid';
  }
  const newStart = zonedTimeToUtc(
    day,
    edit.start_time ?? clock(start),
    timeZone,
  );
  if (!newStart) return 'invalid';
  let newEnd: Date | null;
  if (edit.end_time) {
    newEnd = zonedTimeToUtc(
      localDateIn(newStart, timeZone),
      edit.end_time,
      timeZone,
    );
    // An end at or before the start is the next morning.
    if (newEnd && newEnd <= newStart) {
      newEnd = new Date(newEnd.getTime() + DAY_MS);
    }
  } else {
    // Moved as a whole: as long as it was.
    newEnd = new Date(newStart.getTime() + (end.getTime() - start.getTime()));
  }
  if (!newEnd) return 'invalid';
  return { start: newStart.toISOString(), end: newEnd.toISOString() };
}

/** A change to one existing event's words, place or time. */
@Injectable()
export class EditEventActTool implements ActTool {
  readonly name = 'edit_event';
  readonly description =
    "Change an existing event's name, details, place, organizer's notes or time, for the member to confirm.";
  readonly permission = SystemPermissions.EVENTS_UPDATE;
  readonly module = 'events';
  readonly effect = 'propose' as const;
  readonly kind = 'event_change' as const;
  readonly loopOnly = true as const;

  constructor(private readonly events: EventService) {}

  async draft(plan: ActPlan, context: ActToolContext): Promise<ActDraft> {
    const edit = plan.event_edit;
    if (!edit) return { status: 'unclear', missing: 'request' };
    const [event] = await eventsNamed(
      this.events,
      { ...edit, events: edit.events.slice(0, 1) },
      context,
    );
    if (!event) return { status: 'unclear', missing: 'event' };

    const changes: EventChange[] = [];
    const set = (
      field: 'name' | 'description' | 'location',
      value: string | null,
      max: number,
    ) => {
      const after = clean(value, max);
      if (after && after !== event[field]) {
        changes.push({
          field,
          before: event[field] ?? null,
          after,
          added: null,
        });
      }
    };
    set('name', edit.name, EVENT_NAME_MAX_LENGTH);
    set('description', edit.details, EVENT_DESCRIPTION_MAX_LENGTH);
    set('location', edit.location, EVENT_LOCATION_MAX_LENGTH);

    const added = clean(edit.notes_add, EVENT_NOTES_MAX_LENGTH);
    const replaced = clean(edit.notes, EVENT_NOTES_MAX_LENGTH);
    if (added) {
      changes.push({
        field: 'notes',
        before: event.notes ?? null,
        after: notesWith(event.notes ?? null, added),
        added,
      });
    } else if (replaced && replaced !== event.notes) {
      changes.push({
        field: 'notes',
        before: event.notes ?? null,
        after: replaced,
        added: null,
      });
    }

    const moved = movedTimes(event, edit, context.timeZone);
    if (moved === 'invalid') return { status: 'unclear', missing: 'time' };
    if (moved) {
      const was = {
        start: new Date(event.start_time).toISOString(),
        end: new Date(event.end_time).toISOString(),
      };
      if (moved.start !== was.start) {
        changes.push({
          field: 'start_time',
          before: was.start,
          after: moved.start,
          added: null,
        });
      }
      if (moved.end !== was.end) {
        changes.push({
          field: 'end_time',
          before: was.end,
          after: moved.end,
          added: null,
        });
      }
    }
    if (changes.length === 0) return { status: 'unclear', missing: 'changes' };

    const repeats = !!(event.recurrence_rule || event.parent_event_id);
    const payload: EventChangeSuggestionPayload = {
      event: editedEventRef(event),
      repeats,
      scope: repeats && edit.all_meetings ? 'series' : 'instance',
      changes,
      time_zone: context.timeZone,
    };
    return { status: 'draft', payload: { ...payload }, notes: [] };
  }
}
