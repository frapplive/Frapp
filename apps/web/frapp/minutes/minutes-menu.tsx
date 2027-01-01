"use client";

import { useState } from "react";
import { minutesComposerCard } from "@repo/chat-core/composer-card";
import {
  useDeleteMeeting,
  useMyPermissions,
  useRestoreMeeting,
} from "@repo/hooks";
import {
  MINUTES_MENU_WORDS,
  minutesDeleteLine,
  type MinutesMenuKey,
  type MinutesMenuView,
  type MinutesTypeValue,
} from "@repo/hooks/minutes-menu";
import type { MeetingMinutes } from "@repo/hooks/use-meetings";
import {
  deleteMinutes,
  useMinutesMenuModel,
} from "@repo/hooks/minutes-menu-model";
import {
  canAll,
  EDIT_EVENT_PERMISSIONS,
  eventWebHref,
  minutesTranscriptWebHref,
  minutesWebHref,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import { ConfirmDialog } from "../tasks/task-dialogs";
import type { MenuEntry } from "@repo/ui/web/menu";
import type { SymbolName } from "@repo/ui/web/symbol";
import { tellNoticeAs } from "@repo/ui/web/toast";
import { MinutesDetailsDialog } from "./minutes-details";
import { useOpenMinutesEditor } from "./open-minutes-editor";
import { copyText } from "@repo/ui/web/copy";
import { useRouter } from "@repo/ui/web/page-move";

const ICONS: Record<MinutesMenuKey, SymbolName> = {
  details: "adjust",
  edit: "edit",
  attendance: "attendance",
  copyLink: "link",
  sendInChat: "message",
  openEvent: "calendar",
  transcript: "document",
  delete: "delete",
};

const tell = tellNoticeAs("minutes-menu: line");

/**
 * The minutes' ⋯ on web (#7897 row 11): the rows `minutesMenuKeys` lists
 * (`@repo/hooks/minutes-menu`), each doing today's job
 * (`components/meetings/minutes-page.tsx`). Edit details opens its form,
 * Edit minutes the one-page editor, Mark who was there the event's Take
 * attendance, Copy link copies the minutes' address, Send in chat asks
 * where and opens that conversation with the minutes waiting in its box as
 * a card (#8187), Open event and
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
  dropTyping,
}: {
  view: MinutesMenuView;
  /** After a delete lands. */
  onDeleted?: () => void;
  /** Edit minutes, where the page saves something first. */
  onEdit?: (meetingId: string) => void;
  /** The open editor's own type save (`MinutesEditor.saveType`). */
  saveType?: (next: MinutesTypeValue) => Promise<boolean>;
  /** Once the minutes are deleted: an open editor drops what waits to save. */
  dropTyping?: () => void;
}) {
  const router = useRouter();
  const openEditor = useOpenMinutesEditor();
  // Send in chat's picker, mounted only while it asks.
  const [sharing, setSharing] = useState<MeetingMinutes | null>(null);
  const menu = useMinutesMenuModel<MenuEntry>({
    view,
    onDeleted,
    canEditEvents: canAll(
      EDIT_EVENT_PERMISSIONS,
      useMyPermissions().data?.permissions as readonly string[] | undefined,
    ),
    make: (key, row) => ({ ...row, icon: ICONS[key] }),
    moves: {
      edit: (meeting) => (onEdit ? onEdit(meeting.id) : openEditor(meeting.id)),
      attendance: (meeting) =>
        meeting.event_id &&
        router.push(
          `${eventWebHref(meeting.event_id)}&${WEB_ADDRESS_PARAMS.events.attend}=1`,
        ),
      copyLink: (meeting) =>
        copyText(
          `${window.location.origin}${minutesWebHref(meeting.id)}`,
          MINUTES_MENU_WORDS.linkCopied,
          "Copy minutes link",
          MINUTES_MENU_WORDS.copyFailed,
        ),
      sendInChat: (meeting) => setSharing(meeting),
      openEvent: (meeting) =>
        meeting.event_id && router.push(eventWebHref(meeting.event_id)),
      transcript: (meeting) =>
        router.push(minutesTranscriptWebHref(meeting.id)),
    },
  });

  const dialogs = (
    <>
      {menu.details ? (
        <MinutesDetailsDialog
          meeting={menu.details}
          saveType={saveType}
          eventFields={view !== "event"}
          onClose={menu.closeDetails}
        />
      ) : null}
      {sharing ? (
        <SendInChatPicker
          card={() => minutesComposerCard(sharing)}
          onClose={() => setSharing(null)}
        />
      ) : null}
      {menu.deleting ? (
        <DeleteMinutes menu={menu} dropTyping={dropTyping} />
      ) : null}
    </>
  );

  return { entriesFor: menu.entriesFor, dialogs };
}

/** Delete minutes' question, mounted only while it is asked. */
function DeleteMinutes({
  menu,
  dropTyping,
}: {
  menu: ReturnType<typeof useMinutesMenuModel<MenuEntry>>;
  dropTyping?: () => void;
}) {
  const meeting = menu.deleting!;
  const onDeleted = menu.deleted;
  const remove = useDeleteMeeting();
  const restore = useRestoreMeeting();
  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => (next ? null : menu.closeDeleting())}
      title={MINUTES_MENU_WORDS.deleteTitle}
      line={minutesDeleteLine(meeting)}
      agree={{
        label: MINUTES_MENU_WORDS.deleteAgree,
        unmet: MINUTES_MENU_WORDS.deleteUnmet,
      }}
      commit={MINUTES_MENU_WORDS.deleteCommit}
      pending={remove.isPending}
      onConfirm={() =>
        void deleteMinutes({ remove, restore }, meeting, {
          tell,
          dropTyping,
          onDeleted,
        })
      }
    />
  );
}
