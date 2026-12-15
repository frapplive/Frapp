import { createHash } from 'node:crypto';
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
import { ConflictError, InvalidInputError } from '#domain/errors/domain-error';
import type { AiSuggestionPayload } from '#domain/entities/ai-suggestion.entity';
import type { Event } from '#domain/entities/event.entity';
import type { ChangeFieldSpec } from '#domain/utils/ai-suggestion-changes';
import { validTimeZone } from '#domain/utils/zoned-time';
import type {
  AiSuggestionChangeLog,
  AiSuggestionCommitResult,
  AiSuggestionKindHandler,
} from './ai-suggestion-kinds';
import { EventChannelService } from './event-channel.service';
import type { EventMutationScope, UpdateEventInput } from './event-input';
import { EventService } from './event.service';

/**
 * Ask's edits to an event that is already on the calendar (2026-12-15,
 * Paul: "Can I not just like edit the notes for the event or like look where
 * those exist and then add them?"). Two kinds, because they need different
 * permissions:
 *
 * - `agenda_items`: items added to an event's agenda. Anyone who can read
 *   the event may add one (#7689), so the card needs only what the event
 *   route needs, and {@link EventChannelService.addAgendaItem} applies the
 *   rest at Confirm (after the start only an editor adds, to New business;
 *   once over, nothing).
 * - `event_change`: the event's name, details, place, organizer's notes or
 *   time. Needs `events:update`, as the event form does, and goes through
 *   {@link EventService.update}.
 *
 * Neither changes who is invited, points, the type, or deletes anything:
 * those stay in the event form.
 */

/** A card's agenda items at most; a member names a few at a time. */
export const AGENDA_ITEMS_CARD_MAX = 10;
/** The events an agenda card offers to pick from, likeliest first. */
export const AGENDA_EVENT_CHOICES_MAX = 4;
const EDIT_SUGGESTION_EXPIRY_DAYS = 1;
const INSTANT_MAX_LENGTH = 40;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** An event a card names, as the card shows it. */
export interface EditedEventRef {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  /** A dated event's first and last day (all day, or time to be set). */
  start_date: string | null;
  end_date: string | null;
}

export interface AgendaItemsSuggestionPayload {
  items: string[];
  /** The events the member may have meant, likeliest first. */
  events: EditedEventRef[];
  /** The one the items go to: the first, until the member picks another. */
  event_id: string;
}

/** What an `event_change` card may change. */
export const EVENT_CHANGE_FIELDS = [
  'name',
  'description',
  'location',
  'notes',
  'start_time',
  'end_time',
] as const;
export type EventChangeField = (typeof EVENT_CHANGE_FIELDS)[number];

export interface EventChange {
  field: EventChangeField;
  /** What the event held when the card was made. */
  before: string | null;
  /** What it will hold. */
  after: string | null;
  /**
   * Notes only: the text added to the end. Added again to the notes as they
   * stand at Confirm, so an edit made in between is kept.
   */
  added: string | null;
}

export interface EventChangeSuggestionPayload {
  event: EditedEventRef;
  /** The event is one meeting of a repeating series. */
  repeats: boolean;
  /** This meeting only, or every meeting from it on. */
  scope: EventMutationScope;
  changes: EventChange[];
  /** The member's zone when the card was made. */
  time_zone: string | null;
}

const FIELD_MAX: Record<EventChangeField, number> = {
  name: EVENT_NAME_MAX_LENGTH,
  description: EVENT_DESCRIPTION_MAX_LENGTH,
  location: EVENT_LOCATION_MAX_LENGTH,
  notes: EVENT_NOTES_MAX_LENGTH,
  start_time: INSTANT_MAX_LENGTH,
  end_time: INSTANT_MAX_LENGTH,
};

export function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length > max ? trimmed.slice(0, max).trimEnd() : trimmed;
}

function instantOrNull(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > INSTANT_MAX_LENGTH) {
    return null;
  }
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}

function dayOrNull(value: unknown): string | null {
  return typeof value === 'string' && DAY.test(value) ? value : null;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** An event as a card names it, from the event itself. */
export function editedEventRef(event: Event): EditedEventRef {
  return {
    id: event.id,
    name: event.name,
    start_time: event.start_time,
    end_time: event.end_time,
    start_date: event.start_date ?? null,
    end_date: event.end_date ?? null,
  };
}

function eventRefOrNull(value: unknown): EditedEventRef | null {
  const raw = record(value);
  if (!raw) return null;
  const id = typeof raw.id === 'string' && UUID.test(raw.id) ? raw.id : null;
  const name = text(raw.name, EVENT_NAME_MAX_LENGTH);
  const start = instantOrNull(raw.start_time);
  const end = instantOrNull(raw.end_time);
  if (!id || !name || !start || !end) return null;
  return {
    id: id.toLowerCase(),
    name,
    start_time: start,
    end_time: end,
    start_date: dayOrNull(raw.start_date),
    end_date: dayOrNull(raw.end_date),
  };
}

/** Agenda items as the agenda keeps them, once each, `max` at most. */
export function agendaItemsOf(
  value: unknown,
  max = AGENDA_ITEMS_CARD_MAX,
): string[] {
  if (!Array.isArray(value)) return [];
  const items: string[] = [];
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const item = normalizeAgendaText(raw).slice(0, EVENT_AGENDA_ITEM_MAX);
    if (item && !items.includes(item)) items.push(item);
    if (items.length === max) break;
  }
  return items;
}

/** Reads a stored payload back; the shape `normalizeProposal` wrote. */
export function readAgendaItemsPayload(
  payload: AiSuggestionPayload,
): AgendaItemsSuggestionPayload {
  const events = (Array.isArray(payload.events) ? payload.events : [])
    .map(eventRefOrNull)
    .filter((event): event is EditedEventRef => event !== null)
    .slice(0, AGENDA_EVENT_CHOICES_MAX);
  const picked =
    typeof payload.event_id === 'string'
      ? payload.event_id.toLowerCase()
      : null;
  return {
    items: agendaItemsOf(payload.items),
    events,
    event_id:
      events.find((event) => event.id === picked)?.id ?? events[0]?.id ?? '',
  };
}

function changeOrNull(value: unknown): EventChange | null {
  const raw = record(value);
  if (!raw) return null;
  const field = (EVENT_CHANGE_FIELDS as readonly unknown[]).includes(raw.field)
    ? (raw.field as EventChangeField)
    : null;
  if (!field) return null;
  const added =
    field === 'notes' ? text(raw.added, EVENT_NOTES_MAX_LENGTH) : null;
  return {
    field,
    before: fieldValue(field, raw.before),
    after: fieldValue(field, raw.after),
    added,
  };
}

/**
 * A field's value as a card stores it: a moment as ISO, words trimmed, and
 * nothing (an empty string, spaces) as null. The stale check reads the
 * event as it is now the same way, so a place saved as "" or notes with a
 * trailing newline match the card made from them.
 */
function fieldValue(field: EventChangeField, value: unknown): string | null {
  return field === 'start_time' || field === 'end_time'
    ? instantOrNull(value)
    : text(value, FIELD_MAX[field]);
}

/**
 * Whether a change can go to every meeting from this one on. A new time is
 * this meeting's own (a series moves from its first meeting, in the event
 * form), and notes added to are added to this meeting's notes: copied to
 * every meeting they would replace each meeting's own notes.
 */
export function canChangeSeries(changes: readonly EventChange[]): boolean {
  return !changes.some(
    (change) =>
      change.field === 'start_time' ||
      change.field === 'end_time' ||
      (change.field === 'notes' && change.added !== null),
  );
}

/** Reads a stored payload back; the shape `normalizeProposal` wrote. */
export function readEventChangePayload(
  payload: AiSuggestionPayload,
): EventChangeSuggestionPayload | null {
  const event = eventRefOrNull(payload.event);
  if (!event) return null;
  const seen = new Set<EventChangeField>();
  const changes: EventChange[] = [];
  for (const raw of Array.isArray(payload.changes) ? payload.changes : []) {
    const change = changeOrNull(raw);
    if (!change || seen.has(change.field)) continue;
    seen.add(change.field);
    changes.push(change);
  }
  const repeats = payload.repeats === true;
  const zone =
    typeof payload.time_zone === 'string' &&
    validTimeZone(payload.time_zone) === payload.time_zone
      ? payload.time_zone
      : null;
  return {
    event,
    repeats,
    scope:
      repeats && payload.scope === 'series' && canChangeSeries(changes)
        ? 'series'
        : 'instance',
    changes,
    time_zone: zone,
  };
}

/** The notes with `added` on the end, on a line of its own. */
export function notesWith(current: string | null, added: string): string {
  const before = current?.trimEnd() ?? '';
  return (before ? `${before}\n${added}` : added).slice(
    0,
    EVENT_NOTES_MAX_LENGTH,
  );
}

/**
 * A stable id for a card's item: the same card and words, the same id, so
 * a Confirm tried again adds what is missing and never a second copy, even
 * after the member left items off between the tries. A card's items are
 * unlike one another (`agendaItemsOf`), so no two share an id.
 */
export function agendaItemId(suggestionId: string, item: string): string {
  // Prefixed as the agenda's other made ids are (`s-` from a suggestion,
  // `n-` from the minutes); the item's words, hashed, keep it short.
  const words = createHash('sha256').update(item).digest('hex').slice(0, 16);
  return `a-${suggestionId}-${words}`;
}

/** What an agenda card's change log compares (Paul, 2026-11-22). */
export const AGENDA_ITEMS_CHANGE_FIELDS: ChangeFieldSpec = {
  event_id: 'id',
  item_count: 'number',
};

/** What an event change card's change log compares. */
export const EVENT_CHANGE_CHANGE_FIELDS: ChangeFieldSpec = {
  all_meetings: 'boolean',
};

function incomplete(message: string): InvalidInputError {
  return new InvalidInputError({ code: 'ai.suggestion.incomplete', message });
}

/** Items for an event's agenda, for the member to confirm. */
@Injectable()
export class AgendaItemsSuggestionKind implements AiSuggestionKindHandler {
  readonly kind = 'agenda_items' as const;
  // What the agenda route needs (#7689); the service checks the rest.
  readonly requiredPermission = SystemPermissions.MEMBERS_VIEW;
  readonly module = 'events';
  readonly expiresAfterDays = EDIT_SUGGESTION_EXPIRY_DAYS;
  readonly pushCategory = 'events';

  /** The event picked, and how many of the items were kept. */
  readonly changeLog: AiSuggestionChangeLog = {
    fields: AGENDA_ITEMS_CHANGE_FIELDS,
    view: (payload) => {
      const read = readAgendaItemsPayload(payload);
      return { event_id: read.event_id || null, item_count: read.items.length };
    },
  };

  constructor(private readonly agendas: EventChannelService) {}

  describeBatch(count: number): string {
    return count === 1
      ? '1 agenda change to review'
      : `${count} agenda changes to review`;
  }

  normalizeProposal(raw: unknown): AiSuggestionPayload | null {
    const input = record(raw);
    if (!input) return null;
    const read = readAgendaItemsPayload(input);
    if (read.items.length === 0 || read.events.length === 0) return null;
    return { ...read };
  }

  applyEdits(
    payload: AiSuggestionPayload,
    edits: Record<string, unknown>,
  ): AiSuggestionPayload {
    const next = readAgendaItemsPayload(payload);
    if (edits.event_id !== undefined) {
      const picked =
        typeof edits.event_id === 'string'
          ? next.events.find(
              (event) => event.id === String(edits.event_id).toLowerCase(),
            )
          : undefined;
      // Only an event the card offered: the member picks among them.
      if (!picked) throw incomplete('Pick one of the events on the card.');
      next.event_id = picked.id;
    }
    if (edits.items !== undefined) {
      const kept = agendaItemsOf(edits.items).filter((item) =>
        next.items.includes(item),
      );
      next.items = kept;
    }
    return { ...next };
  }

  assertAcceptable(payload: AiSuggestionPayload): void {
    const read = readAgendaItemsPayload(payload);
    if (read.items.length === 0) throw incomplete('Keep at least one item.');
    if (!read.event_id) throw incomplete('Pick the event.');
  }

  async commit(input: {
    chapterId: string;
    userId: string;
    suggestionId: string;
    payload: AiSuggestionPayload;
  }): Promise<AiSuggestionCommitResult> {
    const { items, event_id: eventId } = readAgendaItemsPayload(input.payload);
    // One at a time, in the card's order, through the agenda route's own
    // rules: the event must still be readable and not over. Each item's id
    // comes from the card and its words, so a Confirm tried again after one
    // failed adds what is missing and never a second copy.
    for (const item of items) {
      await this.agendas.addAgendaItem(eventId, input.chapterId, input.userId, {
        id: agendaItemId(input.suggestionId, item),
        text: item,
      });
    }
    return { resultId: eventId };
  }
}

/** A change to an existing event, for the member to confirm. */
@Injectable()
export class EventChangeSuggestionKind implements AiSuggestionKindHandler {
  readonly kind = 'event_change' as const;
  readonly requiredPermission = SystemPermissions.EVENTS_UPDATE;
  readonly module = 'events';
  readonly expiresAfterDays = EDIT_SUGGESTION_EXPIRY_DAYS;
  readonly pushCategory = 'events';

  /**
   * Whether it went to every meeting. The words a card changes are fixed
   * on it: the member edits them in the event form instead.
   */
  readonly changeLog: AiSuggestionChangeLog = {
    fields: EVENT_CHANGE_CHANGE_FIELDS,
    view: (payload) => ({
      all_meetings: readEventChangePayload(payload)?.scope === 'series',
    }),
  };

  constructor(private readonly events: EventService) {}

  describeBatch(count: number): string {
    return count === 1
      ? '1 event change to review'
      : `${count} event changes to review`;
  }

  normalizeProposal(raw: unknown): AiSuggestionPayload | null {
    const input = record(raw);
    if (!input) return null;
    const read = readEventChangePayload(input);
    if (!read || read.changes.length === 0) return null;
    return { ...read };
  }

  applyEdits(
    payload: AiSuggestionPayload,
    edits: Record<string, unknown>,
  ): AiSuggestionPayload {
    const next = readEventChangePayload(payload);
    if (!next) throw incomplete('This card can no longer be read.');
    if (edits.scope !== undefined) {
      if (edits.scope !== 'instance' && edits.scope !== 'series') {
        throw incomplete('Say whether it is this event or every one.');
      }
      next.scope =
        next.repeats && canChangeSeries(next.changes)
          ? edits.scope
          : 'instance';
    }
    return { ...next };
  }

  assertAcceptable(payload: AiSuggestionPayload): void {
    const read = readEventChangePayload(payload);
    if (!read || read.changes.length === 0) {
      throw incomplete('There is nothing to change.');
    }
  }

  async commit(input: {
    chapterId: string;
    userId: string;
    suggestionId: string;
    payload: AiSuggestionPayload;
  }): Promise<AiSuggestionCommitResult> {
    const change = readEventChangePayload(input.payload);
    if (!change) throw incomplete('This card can no longer be read.');
    // As the member can read it now: an event since taken from them is a 404.
    const current = await this.events.findById(
      change.event.id,
      input.chapterId,
      input.userId,
    );
    const patch: UpdateEventInput = {};
    for (const item of change.changes) {
      if (item.field === 'notes' && item.added) {
        patch.notes = notesWith(current.notes, item.added);
        continue;
      }
      // Changed by someone else since the card was made: the member reads
      // the event again rather than overwrite what they never saw.
      if (fieldValue(item.field, current[item.field]) !== item.before) {
        throw new ConflictError({
          code: 'ai.suggestion.stale',
          message: 'The event changed after this card was made.',
        });
      }
      if (item.field === 'name') {
        if (!item.after) throw incomplete('An event needs a name.');
        patch.name = item.after;
      } else if (item.field === 'start_time' || item.field === 'end_time') {
        if (!item.after) throw incomplete('Say when it is.');
        patch[item.field] = item.after;
      } else {
        patch[item.field] = item.after;
      }
    }
    const saved = await this.events.update(
      current.id,
      input.chapterId,
      patch,
      change.scope,
      input.userId,
      change.time_zone,
    );
    return { resultId: saved.id };
  }
}
