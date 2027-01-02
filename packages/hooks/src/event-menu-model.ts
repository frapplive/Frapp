"use client";

import { useState } from "react";
import type { EventAttendanceFields, EventEditScope } from "@repo/validation";
import { failureLine } from "./error-copy";
import {
  EVENT_MENU_WORDS,
  eventDeleteAsksWhich,
  eventGrantsFor,
  eventMenuEntries,
  eventMenuKeys,
  type EventMenuGrants,
  type EventMenuKey,
} from "./event-menu";
import type { Tell } from "./use-failure-line";

/** What the menu needs of an event: its page's read or a Calendar row's. */
export interface EventMenuEvent {
  id: string;
  name: string;
  start_time: string;
  /** What Send in chat's card shows, where the caller has it (#8187). */
  end_time?: string | null;
  location?: string | null;
  parent_event_id?: string | null;
  recurrence_rule?: string | null;
  /** Who made it: they edit and delete it too (`eventGrantsFor`). */
  created_by?: string | null;
  /** What an officer set, which keeps Delete from its maker (`eventGrantsFor`). */
  point_value?: number | null;
  is_mandatory?: boolean | null;
  required_role_ids?: readonly string[] | null;
  required_user_ids?: readonly string[] | null;
  attendance?: EventAttendanceFields;
}

/** The series question's words, as `SeriesQuestion` takes them. */
export const EVENT_DELETE_SERIES_WORDS = {
  title: EVENT_MENU_WORDS.deleteSeriesTitle,
  thisOne: EVENT_MENU_WORDS.deleteThis,
  upcoming: EVENT_MENU_WORDS.deleteUpcoming,
  upcomingNote: "",
} as const;

/**
 * An event's ⋯ as both apps hold it (#7897): the viewer's rows for this
 * event by `eventMenuKeys` (its maker gets Edit and Delete too,
 * `eventGrantsFor`), each made by the app's `make` with its symbol, Edit,
 * Duplicate, Copy link and Send in chat handed to the app's `moves`, and Delete asked
 * first, a repeating event not yet begun which events
 * (`eventDeleteAsksWhich`). Web (`apps/web/frapp/events/event-menu.tsx`)
 * and the phone (`apps/mobile/frapp/events/event-menu.tsx`) draw the
 * question; `remove` is the app's own `useDeleteEvent`, which its specs mock.
 */
export function useEventMenuModel<E>({
  grants,
  hold,
  make,
  moves,
  remove,
  tell,
  onDeleted,
}: {
  grants: EventMenuGrants;
  /**
   * Why a paid write is on hold, or `null`: Edit, Duplicate and Delete are
   * greyed, and the first of them says it.
   */
  hold: string | null;
  make: (
    key: EventMenuKey,
    row: {
      label: string;
      track?: string;
      danger: boolean;
      disabled: boolean;
      detail?: string;
      onSelect: () => void;
    },
  ) => E;
  moves: Record<"edit" | "duplicate" | "copyLink", (id: string) => void> & {
    /** Send in chat: the app asks where, as Forward does (#8187). */
    sendInChat: (event: EventMenuEvent) => void;
  };
  remove: {
    isPending: boolean;
    mutate: (
      target: { id: string; scope: EventEditScope },
      handlers: {
        onSuccess: (deleted: string[]) => void;
        onError: (error: unknown) => void;
      },
    ) => void;
  };
  tell: Tell;
  /** The events that went: every meeting still to come, for a series. */
  onDeleted?: (eventIds: readonly string[]) => void;
}) {
  const [deleting, setDeleting] = useState<{
    event: EventMenuEvent;
    series: boolean;
  } | null>(null);

  const waits = (key: EventMenuKey) =>
    hold !== null &&
    (key === "edit" || key === "duplicate" || key === "delete");
  const entryFor = (
    key: EventMenuKey,
    event: EventMenuEvent,
    why: string | undefined,
  ): E =>
    make(key, {
      label: EVENT_MENU_WORDS[key],
      danger: key === "delete",
      disabled: waits(key),
      detail: why,
      onSelect: () =>
        key === "delete"
          ? setDeleting({
              event,
              series: eventDeleteAsksWhich(event, new Date()),
            })
          : key === "sendInChat"
            ? moves.sendInChat(event)
            : moves[key](event.id),
    });

  return {
    entriesFor: (
      event: EventMenuEvent,
      options: {
        /** Leave Edit out where the header draws it as a button. */
        withEdit?: boolean;
        /** The page's own rows (its minutes'), before the line. */
        extra?: readonly E[];
        /** The page's own rare rows (Delete minutes), after the line. */
        last?: readonly E[];
      } = {},
    ) => {
      const keys = eventMenuKeys(eventGrantsFor(grants, event), {
        withEdit: options.withEdit,
      });
      const first = keys.find(waits);
      return eventMenuEntries(
        keys,
        (key) =>
          entryFor(key, event, key === first ? (hold ?? undefined) : undefined),
        options.extra,
        options.last,
      );
    },
    /** The event Delete is asking about, and whether it asks which ones. */
    deleting,
    close: () => setDeleting(null),
    pending: remove.isPending,
    /** Delete the asked event, this one or all upcoming. */
    run: (scope: EventEditScope) => {
      const event = deleting?.event;
      if (!event) return;
      remove.mutate(
        { id: event.id, scope },
        {
          onSuccess: (deleted) => {
            setDeleting(null);
            tell(EVENT_MENU_WORDS.deleted(event.name));
            onDeleted?.(deleted);
          },
          onError: (error) =>
            tell(failureLine(error, EVENT_MENU_WORDS.deleteFailed), "failed"),
        },
      );
    },
  };
}
