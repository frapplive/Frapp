import { useMemo } from "react";
import {
  attendanceFieldsOf,
  mayEditEvent,
  eventTimingFieldsOf,
  seriesRuleOf,
  seriesStartsIn,
  type EventEditStored,
  type EventEditTarget,
  type SeriesEventFields,
} from "@repo/validation";
import { statusOf } from "@repo/api-sdk";
import { overHeldRow } from "./held-row";
import { useEvent, useEvents } from "./use-events";

/** An event as Edit reads it: what the save compares and where it sends. */
export type EditableEvent = SeriesEventFields & EventEditStored;

const text = (row: Record<string, unknown>, key: string) =>
  typeof row[key] === "string" ? (row[key] as string) : null;

/**
 * `GET /v1/events/:id` read loosely into what Edit compares against, or
 * `null` when the read isn't an event. The agenda is left out on purpose: the
 * form has no field for it, so a save never sends it (`eventEditPatch` skips a
 * key the form leaves out). The notes are read for a drafted change, which
 * can add to them. When check-in opens and the check-in zone are read
 * (#7897): More options edits them, and opens on what is stored.
 */
export function editableEventOf(data: unknown): EditableEvent | null {
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  const id = text(row, "id");
  const name = text(row, "name");
  const start = text(row, "start_time");
  const end = text(row, "end_time");
  if (!id || !name || !start || !end) return null;
  return {
    id,
    name,
    start_time: start,
    end_time: end,
    parent_event_id: text(row, "parent_event_id"),
    recurrence_rule: text(row, "recurrence_rule"),
    location: text(row, "location"),
    description: text(row, "description"),
    notes: text(row, "notes"),
    point_value: typeof row.point_value === "number" ? row.point_value : null,
    attendance: attendanceFieldsOf(row),
    event_type_id: text(row, "event_type_id"),
    check_in_opens_minutes:
      typeof row.check_in_opens_minutes === "number"
        ? row.check_in_opens_minutes
        : null,
    check_in_zone: row.check_in_zone ?? null,
    check_in_zone_name: text(row, "check_in_zone_name"),
    shows_in_channel_id: text(row, "shows_in_channel_id"),
    ...eventTimingFieldsOf(row),
  };
}

/**
 * What Edit opens on (R15Calendar, cutover 3A9, #7008), on web and the
 * phone: the event, its series' rule and head (a generated meeting reads its
 * parent) and the series' real next meetings, so a Repeat change steps from
 * the meeting still to come, as today's editors do. `ready` waits for the
 * parent and the list, so nothing steps from a guess while they load. An event
 * deleted since it was read is `gone`: a form over it could never save.
 */
export function useEventEditTarget(
  eventId: string,
  /** Off: the series' reads (its parent, the list) aren't made. */
  { enabled = true }: { enabled?: boolean } = {},
): {
  target: EventEditTarget<EditableEvent> | null;
  ready: boolean;
  gone: boolean;
  failed: boolean;
  retry: () => void;
} {
  const eventQuery = useEvent(eventId);
  const { data: read } = overHeldRow(eventQuery, null);
  const event = useMemo(() => editableEventOf(read), [read]);
  const parentQuery = useEvent(enabled ? (event?.parent_event_id ?? "") : "");
  const parent = useMemo(
    () => editableEventOf(parentQuery.data),
    [parentQuery.data],
  );
  const inSeries = !!(event?.parent_event_id || event?.recurrence_rule);
  const listQuery = useEvents({ enabled: enabled && inSeries });
  const target = useMemo<EventEditTarget<EditableEvent> | null>(() => {
    if (!event) return null;
    const base = {
      event,
      seriesRule: seriesRuleOf(event, parent),
      parent: event.parent_event_id ? parent : null,
    };
    return { ...base, seriesStarts: seriesStartsIn(base, listQuery.data) };
  }, [event, parent, listQuery.data]);
  const ready =
    target !== null &&
    (!event?.parent_event_id || !parentQuery.isPending) &&
    !(inSeries && listQuery.isLoading);
  return {
    target,
    ready,
    gone: statusOf(eventQuery.error) === 404,
    failed: eventQuery.isError && read === undefined,
    retry: () => void eventQuery.refetch(),
  };
}

/**
 * Whether the viewer may open an event's Edit (`mayEditEvent`), for web's
 * `/events?event=<id>&edit=1` and the phone's `/event-edit`: an
 * `events:update` holder at once, whoever made it once the event is read
 * (Paul, 2026-12-16), anyone else no. `undefined` while that is still
 * unknown, so a gate draws nothing rather than sending the event's maker
 * away. An event that can't be read is a no. Each app passes its own reads
 * (`useMyPermissions`, `useViewerUserId`, `useEvent`), which its specs mock.
 */
export function eventEditOpensFor({
  permissions,
  viewerId,
  event,
  eventFailed,
}: {
  permissions: readonly string[] | undefined;
  viewerId: string | null;
  event: unknown;
  eventFailed: boolean;
}): boolean | undefined {
  if (permissions === undefined) return undefined;
  if (mayEditEvent({}, viewerId, permissions)) return true;
  if (event && typeof event === "object") {
    const createdBy = (event as { created_by?: unknown }).created_by;
    if (!viewerId) return undefined;
    return mayEditEvent(
      { created_by: typeof createdBy === "string" ? createdBy : null },
      viewerId,
      permissions,
    );
  }
  return eventFailed ? false : undefined;
}
