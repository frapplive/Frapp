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
import {
  MINUTES_MENU_WORDS,
  minutesDeleteLine,
  minutesMenuKeys,
  minutesMenuLabel,
  minutesMenuParts,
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
}: {
  view: MinutesMenuView;
  /** After a delete lands. */
  onDeleted?: () => void;
  /** Edit minutes, where the page saves something first. */
  onEdit?: (meetingId: string) => void;
  /** The open editor's own type save (`MinutesEditor.saveType`). */
  saveType?: (next: MinutesTypeValue) => Promise<boolean>;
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
            router.push(
              `${eventWebHref(eventId)}&${WEB_ADDRESS_PARAMS.events.attend}=1`,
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
          onSelect: () => eventId && router.push(eventWebHref(eventId)),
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
    const { rows, last } = minutesMenuParts(
      minutesMenuKeys(meeting, {
        view,
        canEditEvents,
        posting: options.posting,
      }).filter((key) => !options.without?.includes(key)),
    );
    return {
      rows: rows.map((key) => entryFor(key, meeting)),
      last: last.map((key) => entryFor(key, meeting)),
    };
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
  onClose,
  onDeleted,
}: {
  meeting: MeetingMinutes;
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
      onConfirm={() =>
        remove.mutate(meeting.id, {
          onSuccess: () => {
            toast({ line: MINUTES_MENU_WORDS.deleted });
            onDeleted();
          },
          onError: (error) =>
            toast({
              line: `${MINUTES_MENU_WORDS.deleteFailed} ${errorCopy(error)}`,
            }),
        })
      }
    />
  );
}

/** The minutes' rows as one ⋯: the rows, then a line and Delete minutes. */
export function minutesMenuEntries(parts: {
  rows: MenuEntry[];
  last: MenuEntry[];
}): MenuEntry[] {
  return parts.last.length > 0
    ? [...parts.rows, "separator", ...parts.last]
    : parts.rows;
}
