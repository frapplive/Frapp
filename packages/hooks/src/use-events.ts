"use client";

import {
  queryOptions,
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { heldRow } from "./held-row";
import { pickFields } from "./kept-rows";
import {
  isRequestTimeout,
  serverMessageOf,
  type components,
} from "@repo/api-sdk";
import {
  eventHasStarted,
  type EventAttendanceStatus,
  type EventEditScope,
  type SeriesEventFields,
} from "@repo/validation";
import { KEPT_WHILE_OPEN } from "./warm-reads";

/** The key {@link useEvents} reads, for writers and the kept-answer caches. */
export function eventsQueryKey(chapterId: string | null | undefined) {
  return ["events", chapterId] as const;
}

/**
 * The fields a calendar list draws and files a row by (its line, its timing,
 * its series, who it's for). An event's notes, agenda, description,
 * attachments and check-in zone are left out: the list never reads them, and
 * the detail screen loads its own copy (Paul, 2026-11-26: "leave out anything
 * sensitive"). What web's shell cache and the phone's kept rows keep of a
 * `GET /v1/events` answer (`spec/ui/resilience/caching.md` § Shell cache).
 */
export const KEPT_EVENT_LIST_FIELDS = [
  "id",
  "name",
  "location",
  "start_time",
  "end_time",
  "timing",
  "start_date",
  "end_date",
  "is_tentative",
  "calendar_only",
  "recurrence_rule",
  "parent_event_id",
  "event_type_id",
  "point_value",
  "check_in_opens_minutes",
  "is_mandatory",
  "required_role_ids",
  "optional_role_ids",
  "excluded_role_ids",
  "required_user_ids",
  "optional_user_ids",
  "excluded_user_ids",
  "others_invited",
  "no_base_role",
  "base_role_ids",
  "unheld_role_ids",
  "attendance_picks",
] as const;

/**
 * A `GET /v1/events` answer with each row cut to
 * {@link KEPT_EVENT_LIST_FIELDS}, or undefined for anything that isn't a list.
 */
export function keptEventList(data: unknown): unknown[] | undefined {
  if (!Array.isArray(data)) return undefined;
  return data.map(
    (event: unknown) => pickFields(event, KEPT_EVENT_LIST_FIELDS) ?? event,
  );
}

/**
 * What deleting `id` took with it, of a `GET /v1/events` answer: the event, and
 * for a series every meeting of it that hasn't begun, as the server picks them.
 */
function eventsDeleted(
  listed: unknown,
  id: string,
  scope: EventEditScope | undefined,
  now: Date,
): string[] {
  if (scope !== "series" || !Array.isArray(listed)) return [id];
  const rows = listed as SeriesEventFields[];
  const headOf = (row: SeriesEventFields) => row.parent_event_id ?? row.id;
  const pressed = rows.find((row) => row.id === id);
  if (!pressed) return [id];
  return rows
    .filter(
      (row) =>
        row.id === id ||
        (headOf(row) === headOf(pressed) && !eventHasStarted(row, now)),
    )
    .map((row) => row.id);
}

/** The read useEvents makes, for a screen that loads it ahead (#7607). */
export function eventsQuery(client: FrappClient, chapterId: string | null) {
  return queryOptions({
    queryKey: eventsQueryKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/events", { signal });
      if (error) throw error;
      return data;
    },
    staleTime: 30_000,
    gcTime: KEPT_WHILE_OPEN,
  });
}

export function useEvents(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...eventsQuery(client, chapterId),
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/** The read useEvent makes, for a row that loads it ahead (#7607). */
export function eventQuery(
  client: FrappClient,
  chapterId: string | null,
  id: string,
) {
  return queryOptions({
    queryKey: ["events", chapterId, id],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/events/{id}", {
        signal,
        params: { path: { id } },
      });
      if (error) throw error;
      return data;
    },
    staleTime: 30_000,
  });
}

export function useEvent(
  id: string,
  {
    fromList = false,
  }: {
    /**
     * Draw from the Calendar's row while the event is read (#7607). The list
     * carries the whole event but the viewer's three `can_…` answers. For a
     * page that shows it: a form fills in from the read alone.
     */
    fromList?: boolean;
  } = {},
) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...eventQuery(client, chapterId, id),
    placeholderData: fromList
      ? () => heldRow(queryClient, eventsQueryKey(chapterId), id)
      : undefined,
    enabled: !!id,
  });
}

/**
 * Why `useCreateEvent` rejected when the server's answer was lost: the event
 * may exist. Callers show it as is.
 */
/** Gateway statuses: the edge answered, so the origin's outcome is unknown. */
const LOST_ANSWER_STATUSES = new Set([502, 503, 504]);

export const EVENT_CREATE_UNCONFIRMED =
  "The server didn't confirm it. Check the Calendar before trying again: the event may already be there.";

export function useCreateEvent() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["events", "create-event"],
    mutationFn: async (body: {
      name: string;
      description?: string;
      location?: string;
      // A timed event sends its times; an all-day or time-TBD one sends
      // `timing` and its days instead, and the API writes the bounds (#6098).
      start_time?: string;
      end_time?: string;
      timing?: "timed" | "all_day" | "time_tbd";
      start_date?: string;
      end_date?: string;
      // Sent only when true, so a create still works against an API from
      // before the fields.
      is_tentative?: boolean;
      calendar_only?: boolean;
      // Omitted on a calendar-only event, which the API stores with 0.
      point_value?: number;
      is_mandatory: boolean;
      recurrence_rule?: string;
      // Attendance by role (`@repo/validation` § event-attendance). Send
      // `others_invited` whenever a role list is sent.
      required_role_ids?: string[];
      optional_role_ids?: string[];
      excluded_role_ids?: string[];
      // People one by one (#6304); sent only when the event names someone, so
      // a plain create still works against an API from before the fields.
      required_user_ids?: string[];
      optional_user_ids?: string[];
      excluded_user_ids?: string[];
      others_invited?: boolean;
      // Members with no base role (#8816); sent only when they're invited,
      // since the API leaves them out by itself.
      no_base_role?: EventAttendanceStatus;
      notes?: string;
      // Mirrors CreateEventDto: at least 3 vertices, and the field is omitted
      // rather than sent empty when the event has no geofence (@ArrayMinSize(3)
      // makes [] a 400 here, unlike on update).
      check_in_zone?: components["schemas"]["GeofenceCoordinateDto"][];
      check_in_zone_name?: string;
      // Minutes before the start that check-in opens; the server defaults it.
      check_in_opens_minutes?: number;
      // One of the chapter's event types (`useEventTypes`), or omitted.
      event_type_id?: string;
      // Both or neither: posts the event's card to this chat channel. The API
      // refuses either key on an event that keeps anyone out.
      channel_id?: string;
      client_message_id?: string;
    }) => {
      // An answer that was lost is not a refusal: the origin may or may not
      // have written the row, and nothing here resends its key for the
      // route's dedupe (#3984) to catch, so it rejects as
      // unconfirmed rather than "failed", which invites a duplicate (#1717).
      // Three shapes: the client giving up on the answer (#3433), a gateway's
      // own 502/503/504 whatever body it carries, and any other non-2xx that
      // carries no message of the API's (an empty body, or an edge's page:
      // the client hands both back as a bare `{ statusCode }`, #3394).
      const result = await client
        // The contract marks `point_value` required for its default; a
        // calendar-only event leaves it out and the API stores 0 (#6098).
        .POST("/v1/events", {
          body: { ...body, point_value: body.point_value ?? 0 },
        })
        .catch((thrown: unknown) => {
          if (isRequestTimeout(thrown)) {
            throw new Error(EVENT_CREATE_UNCONFIRMED, { cause: thrown });
          }
          throw thrown;
        });
      const { data, error, response } = result;
      if (
        !response.ok &&
        (LOST_ANSWER_STATUSES.has(response.status) ||
          serverMessageOf(error) === null)
      ) {
        throw new Error(EVENT_CREATE_UNCONFIRMED, { cause: error });
      }
      if (error) throw error;
      return data;
    },
    // Not even web's default retry of a lost answer: no key rides along for
    // the route's dedupe (#3984), so a repeat of a create that landed is a second event (#1717). The
    // member is told to check the calendar instead.
    retry: false,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: eventsQueryKey(chapterId) });
    },
    onError: (error) => {
      // The event may exist, and the copy says to check for it: refetch the
      // list so a cached one doesn't hide it.
      if (
        error instanceof Error &&
        error.message === EVENT_CREATE_UNCONFIRMED
      ) {
        void queryClient.invalidateQueries({
          queryKey: eventsQueryKey(chapterId),
        });
      }
    },
  });
}

export function useUpdateEvent() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["events", "update-event"],
    mutationFn: async ({
      id,
      body,
    }: {
      id: string;
      body: {
        name?: string;
        description?: string;
        location?: string;
        start_time?: string;
        end_time?: string;
        point_value?: number;
        is_mandatory?: boolean;
        // `null` ends a series (`UpdateEventDto` lets `@IsOptional` pass it).
        recurrence_rule?: string | null;
        required_role_ids?: string[];
        optional_role_ids?: string[];
        excluded_role_ids?: string[];
        required_user_ids?: string[];
        optional_user_ids?: string[];
        excluded_user_ids?: string[];
        others_invited?: boolean;
        no_base_role?: EventAttendanceStatus;
        notes?: string;
        // Mirrors UpdateEventDto, which deliberately drops @ArrayMinSize so an
        // empty array clears a stored zone.
        check_in_zone?: components["schemas"]["GeofenceCoordinateDto"][];
        check_in_zone_name?: string;
        check_in_opens_minutes?: number;
        // `null` clears the type; omitted leaves it.
        event_type_id?: string | null;
        // Which rows of a repeating series the edit reaches
        // (`spec/behavior/events.md` § Event Creation).
        scope?: "instance" | "series";
      };
    }) => {
      const { data, error } = await client.PATCH("/v1/events/{id}", {
        params: { path: { id } },
        // The generated type has no `null` for the rule; the DTO accepts it.
        body: body as components["schemas"]["UpdateEventDto"],
      });
      if (error) throw error;
      return data;
    },
    // Refused too: it may be gone, and what is on screen then says so.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: eventsQueryKey(chapterId) });
    },
  });
}

export function useDeleteEvent() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["events", "delete-event"],
    // `scope: "series"` cancels a repeating series from now forward. The
    // answer is the ids it deleted, for a page one of them is open on.
    mutationFn: async ({
      id,
      scope,
    }: {
      id: string;
      scope?: EventEditScope;
    }) => {
      const { error } = await client.DELETE("/v1/events/{id}", {
        params: { path: { id }, ...(scope ? { query: { scope } } : {}) },
      });
      if (error) throw error;
      const listed = queryClient.getQueryData(eventsQueryKey(chapterId));
      return eventsDeleted(listed, id, scope, new Date());
    },
    // Refused too: it may be gone, and what is on screen then says so.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: eventsQueryKey(chapterId) });
    },
  });
}
