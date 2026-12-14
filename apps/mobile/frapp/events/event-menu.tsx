import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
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
  type EventEditScope,
} from "@repo/validation";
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

/** What the menu needs of an event: its screen's read or a Calendar row's. */
export interface EventMenuEvent {
  id: string;
  name: string;
  start_time: string;
  parent_event_id?: string | null;
  recurrence_rule?: string | null;
}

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
} = {}): {
  entriesFor: (
    event: EventMenuEvent,
    options?: { withEdit?: boolean; extra?: readonly MenuEntry[] },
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
          icon: SYMBOLS.edit,
          disabled: hold.hold !== null,
          onSelect: () => router.push(asRoute(eventEditPath(event.id))),
        };
      case "duplicate":
        return {
          label: EVENT_MENU_WORDS.duplicate,
          icon: SYMBOLS.duplicate,
          disabled: hold.hold !== null,
          onSelect: () => router.push(asRoute(duplicateEventPath(event.id))),
        };
      case "copyLink":
        return {
          label: EVENT_MENU_WORDS.copyLink,
          icon: SYMBOLS.copyLink,
          onSelect: () =>
            copyText(
              `${webAppOrigin()}${eventWebHref(event.id)}`,
              EVENT_MENU_WORDS.linkCopied,
              EVENT_MENU_WORDS.copyFailed,
            ),
        };
      case "delete":
        return {
          label: EVENT_MENU_WORDS.delete,
          icon: SYMBOLS.delete,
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
    const entries: MenuEntry[] = [
      ...keys
        .filter((key) => key !== "delete")
        .map((key) => entryFor(key, event)),
      ...(options.extra ?? []),
    ];
    if (keys.includes("delete")) {
      entries.push("separator", entryFor("delete", event));
    }
    return entries;
  };

  const dialogs = (
    <>
      <ConfirmStep
        open={deleting !== null && !deleting.series}
        onClose={() => setDeleting(null)}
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
 * The one row of a menu that has only one, drawn as its own icon button
 * rather than behind a ⋯ (#7897), web's `loneEntry`. A red row always stays
 * in a menu, asked first.
 */
export function loneEntry(
  entries: readonly MenuEntry[] | undefined,
): Exclude<MenuEntry, "separator"> | null {
  const rows = (entries ?? []).filter(
    (entry): entry is Exclude<MenuEntry, "separator"> => entry !== "separator",
  );
  return rows.length === 1 && !rows[0]!.danger ? rows[0]! : null;
}
