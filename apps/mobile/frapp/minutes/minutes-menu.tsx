import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import {
  useDeleteMeeting,
  useMyPermissions,
  type MeetingMinutes,
} from "@repo/hooks";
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
import {
  canAll,
  EDIT_EVENT_PERMISSIONS,
  minutesWebHref,
} from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { asRoute } from "@/lib/href";
import {
  attendancePath,
  eventPath,
  minutesPartPath,
  minutesPath,
} from "../shell/places";
import { ConfirmStep } from "../tasks/task-sheets";
import { copyText } from "../ui/copy";
import type { MenuEntry } from "../ui/menu";
import type { SymbolName } from "../ui/symbol";
import { toast } from "../ui/toast";
import { MinutesDetailsSheet } from "./minutes-details";

const SYMBOLS: Record<MinutesMenuKey, SymbolName> = {
  details: "details",
  edit: "edit",
  attendance: "attendance",
  copyLink: "link",
  openEvent: "event",
  transcript: "document",
  delete: "delete",
};

/**
 * The minutes' ⋯ on the phone (#7897 row 11), web's
 * `apps/web/frapp/minutes/minutes-menu.tsx`: the rows `minutesMenuKeys`
 * lists (`@repo/hooks/minutes-menu`), in its order and words. Edit details
 * opens its sheet, Edit minutes pushes the one-page editor, Mark who was
 * there pushes the event's Take attendance, Copy link copies the minutes'
 * web address, Open event and Transcript push those, and Delete minutes
 * asks first. The minutes editor's header (`view: "editor"`) and the event
 * screen's ⋯ (`view: "event"`) open them; render `dialogs` once.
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
  /** Edit minutes, where the screen saves something first. */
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
    const icon = SYMBOLS[key];
    const eventId = meeting.event_id ?? null;
    switch (key) {
      case "details":
        return { label, icon, onSelect: () => setDetails(meeting) };
      case "edit":
        return {
          label,
          icon,
          onSelect: () =>
            onEdit
              ? onEdit(meeting.id)
              : router.push(asRoute(minutesPath(meeting.id))),
        };
      case "attendance":
        return {
          label,
          icon,
          onSelect: () =>
            eventId && router.push(asRoute(attendancePath(eventId))),
        };
      case "copyLink":
        return {
          label,
          icon,
          onSelect: () =>
            copyText(
              `${webAppOrigin()}${minutesWebHref(meeting.id)}`,
              MINUTES_MENU_WORDS.linkCopied,
              MINUTES_MENU_WORDS.copyFailed,
            ),
        };
      case "openEvent":
        return {
          label,
          icon,
          onSelect: () => eventId && router.push(asRoute(eventPath(eventId))),
        };
      case "transcript":
        return {
          label,
          icon,
          onSelect: () =>
            eventId &&
            router.push(asRoute(minutesPartPath(eventId, "transcript"))),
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
        <MinutesDetailsSheet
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

/** The minutes' rows as one ⋯: the rows, then a line and Delete minutes. */
export function minutesMenuEntries(parts: {
  rows: MenuEntry[];
  last: MenuEntry[];
}): MenuEntry[] {
  return parts.last.length > 0
    ? [...parts.rows, "separator", ...parts.last]
    : parts.rows;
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
    <ConfirmStep
      open
      onClose={onClose}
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
