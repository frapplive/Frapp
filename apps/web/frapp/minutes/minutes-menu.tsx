"use client";

import { useRouter } from "next/navigation";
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
  minutesWebHref,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { pushAddress } from "@/lib/address/address";
import { openMinutesEditor } from "../events/minutes-not-yet";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import { ConfirmDialog } from "../tasks/task-dialogs";
import type { MenuEntry } from "@repo/ui/web/menu";
import type { SymbolName } from "@repo/ui/web/symbol";
import { tellNoticeAs } from "@repo/ui/web/toast";
import { MinutesDetailsDialog } from "./minutes-details";
import { copyText } from "@repo/ui/web/copy";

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
  /** Before Delete minutes sends (an open editor drops what waits to save). */
  beforeDelete?: () => void;
}) {
  const router = useRouter();
  // Send in chat's picker, mounted only while it asks.
  const [sharing, setSharing] = useState<MeetingMinutes | null>(null);
  // Open event and Mark who was there replace the page (the editor is in
  // Calendar's place), so they go through its guard.
  const away = (path: string) => {
    const go = () => router.push(path);
    if (leave) leave(go);
    else go();
  };
  const menu = useMinutesMenuModel<MenuEntry>({
    view,
    onDeleted,
    canEditEvents: canAll(
      EDIT_EVENT_PERMISSIONS,
      useMyPermissions().data?.permissions as readonly string[] | undefined,
    ),
    make: (key, row) => ({ ...row, icon: ICONS[key] }),
    moves: {
      edit: (meeting) =>
        onEdit ? onEdit(meeting.id) : openMinutesEditor(meeting.id),
      attendance: (meeting) =>
        meeting.event_id &&
        away(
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
        meeting.event_id && away(eventWebHref(meeting.event_id)),
      // On the event page: its transcript part, pushed over it (3B4).
      transcript: () =>
        pushAddress({ [WEB_ADDRESS_PARAMS.events.part]: "transcript" }),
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
        <DeleteMinutes menu={menu} beforeDelete={beforeDelete} />
      ) : null}
    </>
  );

  return { entriesFor: menu.entriesFor, dialogs };
}

/** Delete minutes' question, mounted only while it is asked. */
function DeleteMinutes({
  menu,
  beforeDelete,
}: {
  menu: ReturnType<typeof useMinutesMenuModel<MenuEntry>>;
  beforeDelete?: () => void;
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
          beforeDelete,
          onDeleted,
        })
      }
    />
  );
}
