"use client";

import { useState } from "react";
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
import { SeriesQuestion } from "../calendar/series-question";
import { ConfirmDialog } from "../tasks/task-dialogs";
import { duplicateEventPath } from "../tasks/task-paths";
import type { MenuEntry } from "@repo/ui/web/menu";
import type { SymbolName } from "@repo/ui/web/symbol";
import { tellAs } from "@repo/ui/web/toast";
import { copyText } from "@repo/ui/web/copy";
import { useRouter } from "@repo/ui/web/page-move";

export type { EventMenuEvent } from "@repo/hooks/event-menu-model";

/** `/events?event=<id>&edit=1`: the event's Edit (3A9, #7008). */
function eventEditorPath(eventId: string): string {
  return `${eventWebHref(eventId)}&${WEB_ADDRESS_PARAMS.events.edit}=1`;
}

const ICONS: Record<EventMenuKey, SymbolName> = {
  edit: "edit",
  duplicate: "duplicate",
  copyLink: "link",
  sendInChat: "message",
  delete: "delete",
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
}: {
  /**
   * After a delete lands, with every event it took: the page of each is done
   * with, where it is open.
   */
  onDeleted: (eventIds: readonly string[]) => void;
}) {
  const router = useRouter();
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
      edit: (id) => router.push(eventEditorPath(id)),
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
