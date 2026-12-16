import { useRouter } from "expo-router";
import {
  useDeleteEvent,
  useMyPermissions,
  useViewerUserId,
} from "@repo/hooks";
import {
  EVENT_DELETE_SERIES_WORDS,
  useEventMenuModel,
} from "@repo/hooks/event-menu-model";
import {
  EVENT_MENU_WORDS,
  eventMenuGrantsOf,
  loneMenuRow,
  type EventMenuKey,
} from "@repo/hooks/event-menu";
import { eventWebHref } from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { asRoute } from "@/lib/href";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { SeriesQuestion } from "../calendar/series-question";
import { duplicateEventPath, eventEditPath } from "../shell/places";
import { ConfirmStep } from "../tasks/task-sheets";
import { copyText } from "../ui/copy";
import type { MenuEntry } from "../ui/menu";
import type { SymbolName } from "../ui/symbol";
import { toast } from "../ui/toast";

export type { EventMenuEvent } from "@repo/hooks/event-menu-model";

const SYMBOLS: Record<EventMenuKey, SymbolName> = {
  edit: "edit",
  duplicate: "copy",
  copyLink: "link",
  delete: "delete",
};

/**
 * An event's ⋯ on the phone (#7897), web's `events/event-menu.tsx`: the rows
 * `eventMenuKeys` lists (`@repo/hooks/event-menu`), in its order and words.
 * Edit pushes its form, Duplicate pushes New event filled in from it, Copy
 * link copies its web address, and Delete asks first, a repeating one which
 * events. The event screen's header and Calendar's rows (a long press) open
 * the same rows; render `dialogs` once.
 */
export function useEventMenu({
  onDeleted,
}: {
  /** After a delete lands: the event screen goes back. */
  onDeleted?: (eventId: string) => void;
} = {}) {
  const router = useRouter();
  const go = (path: string) => router.push(asRoute(path));
  const menu = useEventMenuModel<MenuEntry>({
    grants: eventMenuGrantsOf(
      useMyPermissions().data?.permissions as readonly string[] | undefined,
      useViewerUserId(),
    ),
    held: usePaidWriteHold().hold !== null,
    remove: useDeleteEvent(),
    tell: (line) => toast({ line }),
    onDeleted,
    make: (key, row) => ({ ...row, icon: SYMBOLS[key] }),
    moves: {
      edit: (id) => go(eventEditPath(id)),
      duplicate: (id) => go(duplicateEventPath(id)),
      copyLink: (id) =>
        copyText(
          `${webAppOrigin()}${eventWebHref(id)}`,
          EVENT_MENU_WORDS.linkCopied,
          EVENT_MENU_WORDS.copyFailed,
        ),
    },
  });
  const deleting = menu.deleting;

  const dialogs = (
    <>
      <ConfirmStep
        open={deleting !== null && !deleting.series}
        onClose={menu.close}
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
