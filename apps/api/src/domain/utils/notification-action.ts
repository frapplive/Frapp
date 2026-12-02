import type { Notification } from '../entities/notification.entity';

/**
 * What a notification row asks its reader to answer, read off the row's own
 * `data` (`spec/behavior/notifications.md` § A row that carries its action).
 * The row names the thing; whether it still waits is read from the thing
 * itself each time the list is served (`NotificationActionService`), so no
 * decision path has to remember to update rows.
 */
export type NotificationActionRef =
  | { type: 'service_hours'; entryId: string; userId: string }
  | { type: 'excuse'; eventId: string; userId: string };

/** The `data.action` a "logged service hours" row is written with. */
export function serviceHoursActionData(entryId: string, userId: string) {
  return { type: 'service_hours' as const, entryId, userId };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringAt(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * The action a row carries, or null for a row that only opens something.
 *
 * - A logged-hours row says so in `data.action`.
 * - An excuse ask is told by what it has carried since #4686: an `events`
 *   target with its `eventId`, and `excuseUserId`, the member who asked. The
 *   decision's own row ("Excused") and the pending reminder carry no
 *   `excuseUserId`, so neither is an ask.
 */
export function notificationActionRef(
  row: Pick<Notification, 'data'>,
): NotificationActionRef | null {
  const data = isRecord(row.data) ? row.data : {};

  const action = isRecord(data.action) ? data.action : null;
  if (action?.type === 'service_hours') {
    const entryId = stringAt(action, 'entryId');
    const userId = stringAt(action, 'userId');
    return entryId && userId
      ? { type: 'service_hours', entryId, userId }
      : null;
  }

  const target = isRecord(data.target) ? data.target : {};
  const excuseUserId = stringAt(data, 'excuseUserId');
  const eventId = stringAt(target, 'eventId');
  if (target.screen === 'events' && excuseUserId && eventId) {
    return { type: 'excuse', eventId, userId: excuseUserId };
  }
  return null;
}

/**
 * Where an ask stands. `waiting` is the only state a client offers Approve
 * and Decline in. `gone` is an ask nothing can answer any more: the entry was
 * deleted, the excuse withdrawn or its event removed, its sender came to the
 * event after all (a Here or Late mark stands), or its sender left the
 * chapter: the cases the event's own Excuses list leaves out. `waiting` does
 * not promise a yes will be taken: Approve on a member an officer marked
 * absent is still a 409, as it is from that list.
 */
export const NOTIFICATION_ACTION_STATES = [
  'waiting',
  'approved',
  'declined',
  'gone',
] as const;
export type NotificationActionState =
  (typeof NOTIFICATION_ACTION_STATES)[number];

export const NOTIFICATION_ACTION_TYPES = ['service_hours', 'excuse'] as const;
export type NotificationActionType = (typeof NOTIFICATION_ACTION_TYPES)[number];

/** A row's action as `GET /v1/notifications` answers it. */
export interface NotificationAction {
  type: NotificationActionType;
  state: NotificationActionState;
  /** Who asks: the member who logged the hours, or sent the excuse. */
  user_id: string;
  /** The service entry (`PATCH /v1/service-entries/{id}/review`). */
  entry_id: string | null;
  /** The event (`PATCH /v1/events/{eventId}/excuses/{userId}`). */
  event_id: string | null;
  /** Who answered it; null while waiting, when gone, or once they are deleted. */
  answered_by: string | null;
}

export type NotificationWithAction = Notification & {
  action: NotificationAction | null;
};
