import { useState } from "react";
import { useRouter } from "expo-router";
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
  minutesWebHref,
} from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { asRoute } from "@/lib/href";
import { eventPath, minutesPartPath, minutesPath } from "../shell/places";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import { ConfirmStep } from "../tasks/task-sheets";
import type { MenuEntry } from "@repo/ui/phone/menu";
import type { SymbolName } from "@repo/ui/phone/symbol";
import { tellNoticeAs } from "@repo/ui/phone/toast";
import { MinutesDetailsSheet } from "./minutes-details";
import { copyText } from "@repo/ui/phone/copy";

const SYMBOLS: Record<MinutesMenuKey, SymbolName> = {
  details: "details",
  edit: "edit",
  attendance: "attendance",
  copyLink: "link",
  sendInChat: "message",
  openEvent: "event",
  transcript: "document",
  delete: "delete",
};

const tell = tellNoticeAs("minutes-menu: line");

/**
 * The minutes' ⋯ on the phone (#7897 row 11), web's
 * `apps/web/frapp/minutes/minutes-menu.tsx`: the rows `minutesMenuKeys`
 * lists (`@repo/hooks/minutes-menu`), in its order and words. Edit details
 * opens its sheet, Edit minutes pushes the one-page editor, Mark who was
 * there pushes the event's Take attendance, Copy link copies the minutes'
 * web address, Send in chat asks where and opens that conversation with the
 * minutes waiting in its box as a card (#8187), Open event and Transcript
 * push those, and Delete minutes
 * asks first. The minutes editor's header (`view: "editor"`) and the event
 * screen's ⋯ (`view: "event"`) open them; render `dialogs` once.
 */
export function useMinutesMenu({
  view,
  onDeleted,
  onEdit,
  saveType,
  beforeDelete,
}: {
  view: MinutesMenuView;
  /** After a delete lands. */
  onDeleted?: () => void;
  /** Edit minutes, where the screen saves something first. */
  onEdit?: (meetingId: string) => void;
  /** The open editor's own type save (`MinutesEditor.saveType`). */
  saveType?: (next: MinutesTypeValue) => Promise<boolean>;
  /** Before Delete minutes sends (an open editor drops what waits to save). */
  beforeDelete?: () => void;
}) {
  const router = useRouter();
  const go = (path: string) => router.push(asRoute(path));
  // Send in chat's picker, mounted only while it asks.
  const [sharing, setSharing] = useState<MeetingMinutes | null>(null);
  const menu = useMinutesMenuModel<MenuEntry>({
    view,
    onDeleted,
    canEditEvents: canAll(
      EDIT_EVENT_PERMISSIONS,
      useMyPermissions().data?.permissions as readonly string[] | undefined,
    ),
    make: (key, row) => ({ ...row, icon: SYMBOLS[key] }),
    // The phone pushes each over the screen, so nothing typed is left.
    moves: {
      edit: (meeting) =>
        onEdit ? onEdit(meeting.id) : go(minutesPath(meeting.id)),
      attendance: (meeting) =>
        meeting.event_id && go(eventPath(meeting.event_id, { tab: "people" })),
      copyLink: (meeting) =>
        copyText(
          `${webAppOrigin()}${minutesWebHref(meeting.id)}`,
          MINUTES_MENU_WORDS.linkCopied,
          "Copy minutes link",
          MINUTES_MENU_WORDS.copyFailed,
        ),
      sendInChat: (meeting) => setSharing(meeting),
      openEvent: (meeting) =>
        meeting.event_id && go(eventPath(meeting.event_id)),
      transcript: (meeting) =>
        meeting.event_id && go(minutesPartPath(meeting.event_id, "transcript")),
    },
  });

  const dialogs = (
    <>
      {menu.details ? (
        <MinutesDetailsSheet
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
    <ConfirmStep
      open
      // Not while the delete is in flight: closing would drop its answer.
      onClose={() => (remove.isPending ? undefined : menu.closeDeleting())}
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
