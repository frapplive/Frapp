"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useDeleteEvent, useMyPermissions, useViewerUserId } from "@repo/hooks";
import { sharedEventCard } from "@repo/hooks/composer-form-cards";
import {
  EVENT_DELETE_SERIES_WORDS,
  useEventMenuModel,
  type EventMenuEvent,
} from "@repo/hooks/event-menu-model";
import {
  EVENT_MENU_WORDS,
  eventMenuGrantsOf,
  loneMenuRow,
  type EventMenuKey,
} from "@repo/hooks/event-menu";
import { eventWebHref, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import { useCalendarMoves } from "../calendar/calendar-moves";
import { SeriesQuestion } from "../calendar/series-question";
import { ConfirmDialog } from "../tasks/task-dialogs";
import { duplicateEventPath } from "../tasks/task-paths";
import { copyText } from "../ui/copy";
import type { MenuEntry } from "../ui/menu";
import { Symbol } from "@repo/ui/web/symbol";
import { tellAs } from "../ui/toast";

export type { EventMenuEvent } from "@repo/hooks/event-menu-model";

/** `/events?event=<id>&edit=1`: the event's Edit (3A9, #7008). */
function eventEditorPath(eventId: string): string {
  return `${eventWebHref(eventId)}&${WEB_ADDRESS_PARAMS.events.edit}=1`;
}

/**
 * `/events?event=<id>&full=1`: the event on its own page, the side panel's
 * expand (#8138). Plain `eventWebHref` opens it beside Calendar's list.
 */
export function eventFullPagePath(eventId: string): string {
  return `${eventWebHref(eventId)}&${WEB_ADDRESS_PARAMS.events.full}=1`;
}

const ICONS: Record<EventMenuKey, ReactNode> = {
  edit: <Symbol name="edit" />,
  duplicate: <Symbol name="duplicate" />,
  copyLink: <Symbol name="link" />,
  sendInChat: <Symbol name="message" />,
  delete: <Symbol name="delete" />,
};

/**
 * An event's ⋯ on web (#7897): the rows `eventMenuKeys` lists
 * (`@repo/hooks/event-menu`), each doing today's job. Edit opens its form,
 * Duplicate opens New event filled in from it, Copy link copies its page's
 * whole address, Send in chat asks which conversation and opens it with the
 * event's card waiting in the box (#8187), and Delete asks first, a repeating one which events to
 * delete (today's `SERIES_SCOPE_COPY`). The event page's header and
 * Calendar's rows (right click) draw the same rows; render `dialogs` once.
 * The phone's twin is `apps/mobile/frapp/events/event-menu.tsx`.
 */
export function useEventMenu({
  onDeleted,
  full = false,
}: {
  /** After a delete lands: the event page leaves for Calendar. */
  onDeleted?: (eventId: string) => void;
  /** On the event's own page: Edit comes back to it, not the panel. */
  full?: boolean;
} = {}) {
  const router = useRouter();
  const go = useCalendarMoves();
  const [sending, setSending] = useState<EventMenuEvent | null>(null);
  const menu = useEventMenuModel<MenuEntry>({
    grants: eventMenuGrantsOf(
      useMyPermissions().data?.permissions as readonly string[] | undefined,
      useViewerUserId(),
    ),
    hold: usePaidWriteHold().hold,
    remove: useDeleteEvent(),
    tell: tellAs("event-menu: line"),
    onDeleted,
    make: (key, row) => ({ ...row, icon: ICONS[key] }),
    moves: {
      edit: (id) =>
        go.open(
          full
            ? `${eventEditorPath(id)}&${WEB_ADDRESS_PARAMS.events.full}=1`
            : eventEditorPath(id),
        ),
      duplicate: (id) => router.push(duplicateEventPath(id)),
      copyLink: (id) =>
        copyText(
          `${window.location.origin}${eventWebHref(id)}`,
          EVENT_MENU_WORDS.linkCopied,
          "Copy event link",
          EVENT_MENU_WORDS.copyFailed,
        ),
      sendInChat: setSending,
    },
  });
  const deleting = menu.deleting;

  const dialogs = (
    <>
      {sending ? (
        <SendInChatPicker
          card={() => sharedEventCard(sending, new Date())}
          onClose={() => setSending(null)}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null && !deleting.series}
        onOpenChange={(next) => (next ? null : menu.close())}
        title={EVENT_MENU_WORDS.deleteTitle}
        line={EVENT_MENU_WORDS.deleteLine}
        commit={EVENT_MENU_WORDS.deleteCommit}
        pending={menu.pending}
        onConfirm={() => menu.run("instance")}
      />
      {deleting?.series ? (
        <SeriesQuestion
          open
          line={EVENT_MENU_WORDS.deleteSeriesLine}
          thisDay={deleting.event.start_time}
          onCancel={menu.close}
          onPick={menu.run}
          words={EVENT_DELETE_SERIES_WORDS}
          commit={{ label: EVENT_MENU_WORDS.deleteCommit, danger: true }}
          pending={menu.pending}
        />
      ) : null}
    </>
  );

  return { entriesFor: menu.entriesFor, dialogs };
}

/** A ⋯ of one row is that row's own icon button (`loneMenuRow`). */
export function loneEntry(
  entries: readonly MenuEntry[] | undefined,
): Exclude<MenuEntry, "separator"> | null {
  return loneMenuRow(entries);
}
