import { EVENT_REPOSITORY } from '#domain/repositories/event.repository.interface';
import type { Event } from '#domain/entities/event.entity';
import { ChatEventNamesService } from '../../src/application/services/chat-event-names.service';
import { baseEvent } from './event-service.fixture';
import { BASE_ROLE } from './inclusions.fixture';

/** The event {@link spring} is, and the text that mentions it. */
export const SPRING_ID = '0b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f';
export const SPRING_TOKEN = `https://app.frapp.live/events?event=${SPRING_ID}`;
/**
 * What a message that only mentions {@link spring} says to someone invited
 * whose own zone nobody knows.
 */
export const SPRING_LINE =
  '"Spring formal" — Saturday, March 6, 2055, 2–6 PM EST at The Lodge';

/**
 * An event for everyone but the alumni, as most new ones are (#8816). Its year
 * is decades off, so its line always names it, whatever year the suite runs in.
 */
export function spring(over: Partial<Event> = {}): Event {
  return {
    ...baseEvent,
    id: SPRING_ID,
    name: 'Spring formal',
    location: 'The Lodge',
    start_time: '2055-03-06T19:00:00.000Z',
    end_time: '2055-03-06T23:00:00.000Z',
    excluded_role_ids: [BASE_ROLE.alumni],
    ...over,
  };
}

/** The event read `ChatEventNamesService` makes, answering `events`. */
export function eventsRead(events: Event[] = []) {
  return {
    findByIds: jest.fn((ids: readonly string[], _chapterId: string) =>
      Promise.resolve(events.filter((event) => ids.includes(event.id))),
    ),
  };
}

/**
 * The real service over that read, for a module that already provides
 * `MEMBER_REPOSITORY`, `RbacService` and `NotificationService`.
 */
export function eventNamesProviders(
  eventRepo: ReturnType<typeof eventsRead> = eventsRead(),
) {
  return [
    ChatEventNamesService,
    { provide: EVENT_REPOSITORY, useValue: eventRepo },
  ];
}

/**
 * The real service for a caller built by hand: `roles` are the reader's, whose
 * `events:update` is `managesEvents`.
 */
export function buildEventNames({
  events = [],
  roles = [],
  managesEvents = false,
  zones = {},
}: {
  events?: Event[];
  roles?: string[];
  managesEvents?: boolean;
  /** The readers' own zones; one left out has none. */
  zones?: Record<string, string>;
} = {}) {
  const eventRepo = eventsRead(events);
  const memberRepo = {
    findByUserAndChapter: jest.fn().mockResolvedValue({ role_ids: roles }),
  };
  const rbac = {
    memberHasAnyPermission: jest.fn().mockResolvedValue(managesEvents),
  };
  const notifications = {
    timeZoneFor: jest.fn((id: string) => Promise.resolve(zones[id] ?? null)),
    timeZonesFor: jest.fn((ids: readonly string[]) =>
      Promise.resolve(new Map(ids.map((id) => [id, zones[id] ?? null]))),
    ),
  };
  const eventNames = new ChatEventNamesService(
    eventRepo as never,
    memberRepo as never,
    rbac as never,
    notifications as never,
  );
  return { eventNames, eventRepo, memberRepo, rbac, notifications };
}
