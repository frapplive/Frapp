"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { CopyPlus, Link2, Pencil, Trash2 } from "lucide-react";
import { useDeleteEvent, useMyPermissions } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  EVENT_MENU_WORDS,
  eventMenuGrantsOf,
  eventMenuKeys,
  type EventMenuKey,
} from "@repo/hooks/event-menu";
import {
  deleteOffersSeriesChoice,
  eventWebHref,
  WEB_ADDRESS_PARAMS,
  type EventEditScope,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { SeriesQuestion } from "../calendar/series-question";
import { ConfirmDialog } from "../tasks/task-dialogs";
import { duplicateEventPath } from "../tasks/task-paths";
import { copyText } from "../ui/copy";
import type { MenuEntry } from "../ui/menu";
import { toast } from "../ui/toast";

/** What the menu needs of an event: its page's read or a Calendar row's. */
export interface EventMenuEvent {
  id: string;
  name: string;
  start_time: string;
  parent_event_id?: string | null;
  recurrence_rule?: string | null;
}

/** `/events?event=<id>&edit=1`: the event's Edit (3A9, #7008). */
export function eventEditorPath(eventId: string): string {
  return `${eventWebHref(eventId)}&${WEB_ADDRESS_PARAMS.events.edit}=1`;
}

const ICONS: Record<EventMenuKey, ReactNode> = {
  edit: <Pencil />,
  duplicate: <CopyPlus />,
  copyLink: <Link2 />,
  delete: <Trash2 />,
};

/**
 * An event's ⋯ on web (#7897): the rows `eventMenuKeys` lists
 * (`@repo/hooks/event-menu`), each doing today's job. Edit opens its form,
 * Duplicate opens New event filled in from it, Copy link copies its page's
 * whole address, and Delete asks first, a repeating one which events to
 * delete (today's `SERIES_SCOPE_COPY`). The event page's header and
 * Calendar's rows (right click) draw the same rows; render `dialogs` once.
 * The phone's twin is `apps/mobile/frapp/events/event-menu.tsx`.
 */
export function useEventMenu({
  onDeleted,
}: {
  /** After a delete lands: the event page leaves for Calendar. */
  onDeleted?: (eventId: string) => void;
} = {}): {
  entriesFor: (
    event: EventMenuEvent,
    options?: {
      /** Leave Edit out where the header draws it as a button. */
      withEdit?: boolean;
      /** The page's own rows (its minutes'), before the line. */
      extra?: readonly MenuEntry[];
    },
  ) => MenuEntry[];
  dialogs: ReactNode;
} {
  const router = useRouter();
  const grants = eventMenuGrantsOf(
    useMyPermissions().data?.permissions as readonly string[] | undefined,
  );
  const hold = usePaidWriteHold();
  const remove = useDeleteEvent();
  const [deleting, setDeleting] = useState<{
    event: EventMenuEvent;
    series: boolean;
  } | null>(null);

  const runDelete = (event: EventMenuEvent, scope: EventEditScope) =>
    remove.mutate(
      { id: event.id, scope },
      {
        onSuccess: () => {
          setDeleting(null);
          toast({ line: EVENT_MENU_WORDS.deleted(event.name) });
          onDeleted?.(event.id);
        },
        onError: (error) =>
          toast({
            line: `${EVENT_MENU_WORDS.deleteFailed} ${errorCopy(error)}`,
          }),
      },
    );

  const entryFor = (key: EventMenuKey, event: EventMenuEvent): MenuEntry => {
    switch (key) {
      case "edit":
        return {
          label: EVENT_MENU_WORDS.edit,
          icon: ICONS.edit,
          disabled: hold.hold !== null,
          onSelect: () => router.push(eventEditorPath(event.id)),
        };
      case "duplicate":
        return {
          label: EVENT_MENU_WORDS.duplicate,
          icon: ICONS.duplicate,
          disabled: hold.hold !== null,
          onSelect: () => router.push(duplicateEventPath(event.id)),
        };
      case "copyLink":
        return {
          label: EVENT_MENU_WORDS.copyLink,
          icon: ICONS.copyLink,
          onSelect: () =>
            copyText(
              `${window.location.origin}${eventWebHref(event.id)}`,
              EVENT_MENU_WORDS.linkCopied,
              EVENT_MENU_WORDS.copyFailed,
            ),
        };
      case "delete":
        return {
          label: EVENT_MENU_WORDS.delete,
          icon: ICONS.delete,
          danger: true,
          onSelect: () =>
            setDeleting({
              event,
              series: deleteOffersSeriesChoice(
                {
                  start_time: event.start_time,
                  parent_event_id: event.parent_event_id ?? null,
                  recurrence_rule: event.recurrence_rule ?? null,
                },
                new Date(),
              ),
            }),
        };
    }
  };

  const entriesFor = (
    event: EventMenuEvent,
    options: { withEdit?: boolean; extra?: readonly MenuEntry[] } = {},
  ): MenuEntry[] => {
    const keys = eventMenuKeys(grants, { withEdit: options.withEdit });
    const common = keys.filter((key) => key !== "delete");
    const entries: MenuEntry[] = [
      ...common.map((key) => entryFor(key, event)),
      ...(options.extra ?? []),
    ];
    if (keys.includes("delete")) {
      entries.push("separator", entryFor("delete", event));
    }
    return entries;
  };

  const dialogs = (
    <>
      <ConfirmDialog
        open={deleting !== null && !deleting.series}
        onOpenChange={(next) => (next ? null : setDeleting(null))}
        title={EVENT_MENU_WORDS.deleteTitle}
        line={EVENT_MENU_WORDS.deleteLine}
        commit={EVENT_MENU_WORDS.deleteCommit}
        pending={remove.isPending}
        onConfirm={() => deleting && runDelete(deleting.event, "instance")}
      />
      {deleting?.series ? (
        <SeriesQuestion
          open
          line={EVENT_MENU_WORDS.deleteSeriesLine}
          thisDay={deleting.event.start_time}
          onCancel={() => setDeleting(null)}
          onPick={(scope) => runDelete(deleting.event, scope)}
          words={{
            title: EVENT_MENU_WORDS.deleteSeriesTitle,
            thisOne: EVENT_MENU_WORDS.deleteThis,
            upcoming: EVENT_MENU_WORDS.deleteUpcoming,
            upcomingNote: "",
          }}
          commit={{ label: EVENT_MENU_WORDS.deleteCommit, danger: true }}
          pending={remove.isPending}
        />
      ) : null}
    </>
  );

  return { entriesFor, dialogs };
}

/**
 * The one row of a menu that has only one, so it is drawn as its own icon
 * button rather than behind a ⋯ (rulebook: "a menu of one or two items
 * becomes buttons"; #7897: "no menu with a single item when a plain icon
 * button would do"). A red row always stays in a menu, asked first.
 */
export function loneEntry(
  entries: readonly MenuEntry[] | undefined,
): Exclude<MenuEntry, "separator"> | null {
  const rows = (entries ?? []).filter(
    (entry): entry is Exclude<MenuEntry, "separator"> => entry !== "separator",
  );
  return rows.length === 1 && !rows[0]!.danger ? rows[0]! : null;
}
