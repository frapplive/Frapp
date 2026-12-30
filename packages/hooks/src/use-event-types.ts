"use client";

import {
  createContext,
  createElement,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  queryOptions,
} from "@tanstack/react-query";
import {
  eventTypeColorKeyOrNull,
  eventTypeHues,
  roleColor,
  type EventTypeColorKey,
  type EventTypeHue,
} from "@repo/validation";
import type { components } from "@repo/api-sdk";
import type { TicketColour } from "@repo/theme/paper";
import { useServesChapterFeatures } from "./tenant-kind";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { eventsQueryKey, useEvent } from "./use-events";
import { KEPT_WHILE_OPEN } from "./warm-reads";

/** One of the chapter's event types, as `GET /v1/event-types` serves it. */
export type EventType = components["schemas"]["EventTypeDto"];

/** What a create or an edit of a type may set. */
export type EventTypeFields = {
  name: string;
  point_value: number;
  is_mandatory: boolean;
  /** Being marked here gives study hours (#8758). */
  counts_study_hours: boolean;
  /** One of `EVENT_TYPE_HUES`; null goes back to the derived hue (#5311). */
  color?: EventTypeHue | null;
};

const eventTypesKey = (chapterId: string | null | undefined) =>
  ["event-types", chapterId] as const;

/** The read useEventTypes makes, for a screen that loads it ahead (#7605). */
export function eventTypesQuery(client: FrappClient, chapterId: string | null) {
  return queryOptions({
    queryKey: eventTypesKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/event-types", { signal });
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60_000,
    gcTime: KEPT_WHILE_OPEN,
  });
}

/**
 * The chapter's event types, in its own order (`spec/behavior/events.md`
 * § Event types). The New event form's Type menu lists them; picking one fills
 * in points and attendance. Needs `members:view`. A council has none, so it
 * never asks.
 */
export function useEventTypes(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const servesChapter = useServesChapterFeatures();
  return useQuery({
    ...eventTypesQuery(client, chapterId),
    enabled: (options?.enabled ?? true) && !!chapterId && servesChapter,
  });
}

/** Add a type at the end of the list. Needs `events:update`. */
export function useCreateEventType() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["event-types", "create"],
    mutationFn: async (body: EventTypeFields) => {
      const { data, error } = await client.POST("/v1/event-types", { body });
      if (error) throw error;
      return data;
    },
    // Returned, so `mutateAsync` settles after the list is re-read.
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: eventTypesKey(chapterId) }),
  });
}

/**
 * Change a type's name, points or attendance. Events already made keep their
 * own values, so only the type list is re-read.
 */
export function useUpdateEventType() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["event-types", "update"],
    mutationFn: async ({
      id,
      body,
    }: {
      id: string;
      body: Partial<EventTypeFields>;
    }) => {
      const { data, error } = await client.PATCH("/v1/event-types/{id}", {
        params: { path: { id } },
        body,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: eventTypesKey(chapterId) }),
  });
}

/**
 * Delete a type. Its events keep their points and attendance and lose the
 * type, so the event reads are refreshed too.
 */
export function useDeleteEventType() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["event-types", "delete"],
    mutationFn: async (id: string) => {
      const { error } = await client.DELETE("/v1/event-types/{id}", {
        params: { path: { id } },
      });
      if (error) throw error;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: eventTypesKey(chapterId) }),
        queryClient.invalidateQueries({ queryKey: eventsQueryKey(chapterId) }),
      ]),
  });
}

type EventHueOf = (eventTypeId: string | null | undefined) => string;

/** An event with no type of its own. */
const EVENT_HUE = roleColor("sky");

const skyOf: EventHueOf = () => EVENT_HUE;

const EventHueContext = createContext<EventHueOf>(skyOf);

/**
 * Reads the chapter's event types once, for every row under it, so
 * a row's hue costs no query of its own. Mounted inside the API
 * client's provider on both apps; a tree without it (a spec, a screen before
 * sign-in) draws every event sky.
 */
export function EventHueProvider({ children }: { children: ReactNode }) {
  const { data } = useEventTypes();
  const hues = useMemo(() => eventTypeHues(data ?? []), [data]);
  const hueOf = useCallback<EventHueOf>(
    (eventTypeId) =>
      (eventTypeId ? hues.get(eventTypeId) : undefined) ?? EVENT_HUE,
    [hues],
  );
  return createElement(EventHueContext.Provider, { value: hueOf }, children);
}

/** The colour each of the chapter's event types gives its tickets. */
export type EventTypeColours = (
  eventTypeId: string | null | undefined,
) => TicketColour;

/**
 * Every type's colour by its id, for a list of tickets that carry only the
 * id. `settled` once there is nothing to wait for (read, failed, or not
 * asked for), so a list can hold its tickets rather than draw them plain and
 * then change them.
 */
export function useEventTypeColours(options?: { enabled?: boolean }): {
  colourOf: EventTypeColours;
  settled: boolean;
} {
  const enabled = options?.enabled ?? true;
  const { data, isError, fetchStatus } = useEventTypes({ enabled });
  const colourOf = useMemo<EventTypeColours>(() => {
    const colours = new Map(
      (data ?? []).map((type) => [
        type.id,
        eventTypeColorKeyOrNull(type.color_key),
      ]),
    );
    return (id) => (id ? colours.get(id) : null) ?? "plain";
  }, [data]);
  // A read paused with no connection has nothing more to say for now.
  const settled = !enabled || !!data || isError || fetchStatus === "paused";
  return { colourOf, settled };
}

/**
 * The colour of an event's type, read from the event as it is now, or
 * `null` (a type with no colour, an event with no type, one not read yet, or
 * one the API 404s for a member it doesn't invite). A card that points at an
 * event draws its stripe in it on web and the phone alike, such as the
 * minutes card (#7285).
 */
export function useEventTypeColorKey(
  eventId: string | null,
): EventTypeColorKey | null {
  const live = useEvent(eventId ?? "");
  const typeId =
    (live.data as { event_type_id?: string | null } | undefined)
      ?.event_type_id ?? null;
  const types = useEventTypes({ enabled: !!typeId });
  if (!typeId) return null;
  const type = (types.data ?? []).find((entry) => entry.id === typeId);
  return eventTypeColorKeyOrNull(type?.color_key);
}
