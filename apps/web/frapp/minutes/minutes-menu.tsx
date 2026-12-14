"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  CalendarDays,
  FileText,
  Link2,
  Pencil,
  SlidersHorizontal,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useDeleteMeeting, useMyPermissions } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { eventMenuEntries } from "@repo/hooks/event-menu";
import {
  MINUTES_MENU_WORDS,
  minutesDeleteLine,
  minutesMenuLabel,
  minutesMenuEntryParts,
  type MinutesMenuKey,
  type MinutesMenuView,
  type MinutesTypeValue,
} from "@repo/hooks/minutes-menu";
import type { MeetingMinutes } from "@repo/hooks";
import {
  canAll,
  EDIT_EVENT_PERMISSIONS,
  eventWebHref,
  minutesWebHref,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { pushAddress } from "@/lib/address/address";
import { openMinutesEditor } from "../events/minutes-not-yet";
import { ConfirmDialog } from "../tasks/task-dialogs";
import { copyText } from "../ui/copy";
import type { MenuEntry } from "../ui/menu";
import { toast } from "../ui/toast";
import { MinutesDetailsDialog } from "./minutes-details";

const ICONS: Record<MinutesMenuKey, ReactNode> = {
  details: <SlidersHorizontal />,
  edit: <Pencil />,
  attendance: <UserCheck />,
  copyLink: <Link2 />,
  openEvent: <CalendarDays />,
  transcript: <FileText />,
  delete: <Trash2 />,
};

/**
 * The minutes' ⋯ on web (#7897 row 11): the rows `minutesMenuKeys` lists
 * (`@repo/hooks/minutes-menu`), each doing today's job
 * (`components/meetings/minutes-page.tsx`). Edit details opens its form,
 * Edit minutes the one-page editor, Mark who was there the event's Take
 * attendance, Copy link copies the minutes' address, Open event and
 * Transcript open those, and Delete minutes asks first. The one-page
 * editor's header (`view: "editor"`) and the event page's ⋯ (`view:
 * "event"`) draw them; render `dialogs` once. The phone's twin is
 * `apps/mobile/frapp/minutes/minutes-menu.tsx`.
 */
export function useMinutesMenu({
  view,
  onDeleted,
  onEdit,
  saveType,
  leave,
  beforeDelete,
}: {
  view: MinutesMenuView;
  /** After a delete lands. */
  onDeleted?: () => void;
  /** Edit minutes, where the page saves something first. */
  onEdit?: (meetingId: string) => void;
  /** The open editor's own type save (`MinutesEditor.saveType`). */
  saveType?: (next: MinutesTypeValue) => Promise<boolean>;
  /**
   * How a row that leaves the page goes: the editor's unsaved guard, so
   * Open event never drops typing it would have asked about.
   */
  leave?: (go: () => void) => void;
  /**
   * Before Delete minutes sends: an open editor drops what waits to save,
   * so nothing is saved to the minutes being deleted.
   */
  beforeDelete?: () => void;
}): {
  /** The rows before the menu's line, and Delete minutes after it. */
  entriesFor: (
    meeting: MeetingMinutes,
    options?: { posting?: boolean; without?: readonly MinutesMenuKey[] },
  ) => { rows: MenuEntry[]; last: MenuEntry[] };
  dialogs: ReactNode;
} {
  const router = useRouter();
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const canEditEvents = canAll(EDIT_EVENT_PERMISSIONS, permissions);
  const [details, setDetails] = useState<MeetingMinutes | null>(null);
  const [deleting, setDeleting] = useState<MeetingMinutes | null>(null);
  // Open event and Mark who was there replace the page (the editor is in
  // Calendar's place), so they go through its guard.
  const go = (next: () => void) => (leave ? leave(next) : next());

  const entryFor = (
    key: MinutesMenuKey,
    meeting: MeetingMinutes,
  ): MenuEntry => {
    const label = minutesMenuLabel(key, view);
    const icon = ICONS[key];
    const eventId = meeting.event_id ?? null;
    switch (key) {
      case "details":
        return { label, icon, onSelect: () => setDetails(meeting) };
      case "edit":
        return {
          label,
          icon,
          onSelect: () =>
            onEdit ? onEdit(meeting.id) : openMinutesEditor(meeting.id),
        };
      case "attendance":
        return {
          label,
          icon,
          onSelect: () =>
            eventId &&
            go(() =>
              router.push(
                `${eventWebHref(eventId)}&${WEB_ADDRESS_PARAMS.events.attend}=1`,
              ),
            ),
        };
      case "copyLink":
        return {
          label,
          icon,
          onSelect: () =>
            copyText(
              `${window.location.origin}${minutesWebHref(meeting.id)}`,
              MINUTES_MENU_WORDS.linkCopied,
              MINUTES_MENU_WORDS.copyFailed,
            ),
        };
      case "openEvent":
        return {
          label,
          icon,
          onSelect: () =>
            eventId && go(() => router.push(eventWebHref(eventId))),
        };
      case "transcript":
        // On the event page: its transcript part, pushed over it (3B4).
        return {
          label,
          icon,
          onSelect: () =>
            pushAddress({ [WEB_ADDRESS_PARAMS.events.part]: "transcript" }),
        };
      case "delete":
        return {
          label,
          icon,
          danger: true,
          onSelect: () => setDeleting(meeting),
        };
    }
  };

  const entriesFor = (
    meeting: MeetingMinutes,
    options: { posting?: boolean; without?: readonly MinutesMenuKey[] } = {},
  ) => {
    return minutesMenuEntryParts(
      meeting,
      { view, canEditEvents, ...options },
      (key) => entryFor(key, meeting),
    );
  };

  const dialogs = (
    <>
      {details ? (
        <MinutesDetailsDialog
          meeting={details}
          saveType={saveType}
          onClose={() => setDetails(null)}
        />
      ) : null}
      {deleting ? (
        <DeleteMinutes
          meeting={deleting}
          beforeDelete={beforeDelete}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            onDeleted?.();
          }}
        />
      ) : null}
    </>
  );

  return { entriesFor, dialogs };
}

/** Delete minutes' question, mounted only while it is asked. */
function DeleteMinutes({
  meeting,
  beforeDelete,
  onClose,
  onDeleted,
}: {
  meeting: MeetingMinutes;
  beforeDelete?: () => void;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const remove = useDeleteMeeting();
  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => (next ? null : onClose())}
      title={MINUTES_MENU_WORDS.deleteTitle}
      line={minutesDeleteLine(meeting)}
      commit={MINUTES_MENU_WORDS.deleteCommit}
      pending={remove.isPending}
      onConfirm={() => {
        beforeDelete?.();
        remove.mutate(meeting.id, {
          onSuccess: () => {
            toast({ line: MINUTES_MENU_WORDS.deleted });
            onDeleted();
          },
          onError: (error) =>
            toast({
              line: `${MINUTES_MENU_WORDS.deleteFailed} ${errorCopy(error)}`,
            }),
        });
      }}
    />
  );
}

/** The minutes' rows as one ⋯: the rows, then a line and Delete minutes. */
export function minutesMenuEntries(parts: {
  rows: MenuEntry[];
  last: MenuEntry[];
}): MenuEntry[] {
  return eventMenuEntries<MenuEntry>(
    [],
    () => "separator",
    parts.rows,
    parts.last,
  );
}
