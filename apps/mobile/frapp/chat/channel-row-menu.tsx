import { useState, type ReactNode } from "react";
import {
  CHANNEL_NOTIFICATIONS_LABEL,
  channelNotificationState,
  useChannelRowMenuModel,
  type ChannelRowActionKey,
  type ChannelRowMenuRow,
  type ChapterCategoryRow,
  type RowMenuChannel,
} from "@repo/hooks";
import {
  END_MUTE_LABEL,
  MESSAGE_MENU_WORDS,
  MUTE_FOR_A_WHILE_LABEL,
  SIDE_PANE_WORDS,
  channelLinkUrl,
  type ChannelNotificationPick,
} from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { copyText } from "../ui/copy";
import type { MenuEntry } from "../ui/menu";
import { PickerList, type PickerOption } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Sheet } from "../ui/sheet";
import { Symbol, type SymbolName } from "../ui/symbol";
import { toast } from "../ui/toast";
import { color } from "../theme";
import { membersPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { DeleteChannelDialog } from "./delete-channel-dialog";
import { NewChannelSheet } from "./new-channel-sheet";

type MenuChannel = RowMenuChannel;

/**
 * Each row's symbol; `on` is a pinned channel. Hide and Arrange never reach
 * this menu (a channel is never hidden; arranging is the filter menu's).
 */
function rowIcon(
  key: ChannelRowActionKey,
  on: boolean | undefined,
): SymbolName {
  switch (key) {
    case "mark-read":
      return "done";
    case "notifications":
      return "notifications";
    case "toggle-pin":
      return on ? "unpinFromTop" : "pinToTop";
    case "copy-link":
      return "link";
    case "edit":
      return "edit";
    case "new-channel":
      return "plus";
    case "delete":
      return "delete";
    default:
      return "details";
  }
}

/**
 * A channel's own menu on the Chat tab (#7833; Paul, 12-10 and 12-13), a
 * long press on its row, with the rows and order of web's right click
 * (`useChannelRowMenuModel`, shared): Mark as read while it's unread, pin to
 * the top, Notifications (with what it does now under it), its details, Copy
 * link; then, for whoever may manage channels, Edit, New channel in that
 * category and Delete, red and last. Notifications opens a sheet of its
 * levels and the mute lengths, where web opens a submenu. Details and Edit
 * open the channel's details screen, where an officer changes it in place.
 * A long press on a category's heading offers New channel there.
 *
 * Arrange channels stays in the filter menu over the list (#7696), so this
 * one stays short.
 */
export function useChannelRowMenus({
  onOpen,
  categories,
  isUnread,
}: {
  onOpen: (channelId: string) => void;
  categories: readonly ChapterCategoryRow[];
  isUnread: (channelId: string) => boolean;
}): {
  entriesFor: (channel: MenuChannel) => MenuEntry[];
  /** A section heading's entries: New channel there, or none. */
  sectionEntriesFor: (sectionKey: string) => MenuEntry[];
  /** Opens New channel in no category: the + over the list. */
  newChannel: () => void;
  node: ReactNode;
} {
  const nav = useShellNav();
  const [notifying, setNotifying] = useState<MenuChannel | null>(null);
  const [deleting, setDeleting] = useState<MenuChannel | null>(null);
  const [creatingIn, setCreatingIn] = useState<string | null | undefined>(
    undefined,
  );

  const model = useChannelRowMenuModel({
    categories,
    isUnread,
    onError: () => toast({ line: SIDE_PANE_WORDS.notificationsFailed }),
    on: {
      notifications: setNotifying,
      details: (channel) => nav(membersPath(channel.id)),
      copyLink: (channel) =>
        copyText(
          channelLinkUrl(webAppOrigin(), channel.id),
          MESSAGE_MENU_WORDS.linkCopied,
        ),
      newChannel: (categoryId) => setCreatingIn(categoryId),
      delete: setDeleting,
      pinFailed: () => toast({ line: SIDE_PANE_WORDS.pinToTopFailed }),
    },
  });

  const toEntry = (row: ChannelRowMenuRow): MenuEntry => ({
    label: row.label,
    icon: rowIcon(row.key, row.on),
    detail: row.detail,
    disabled: row.disabled,
    danger: row.danger,
    onSelect: row.onSelect,
  });

  const entriesFor = (channel: MenuChannel): MenuEntry[] =>
    model
      .rowsFor(channel)
      .map((row) => (row === "separator" ? row : toEntry(row)));

  const sectionEntriesFor = (sectionKey: string): MenuEntry[] =>
    model.sectionRowsFor(sectionKey).map(toEntry);

  const { writes } = model;
  const node = (
    <>
      <NotificationSheet
        channel={notifying}
        state={notifying ? model.notificationsOf(notifying.id) : null}
        onClose={() => setNotifying(null)}
        onPick={(level) => notifying && writes.pick(notifying.id, level)}
        onMute={(ms) => notifying && writes.muteFor(notifying.id, ms)}
        onUnmute={() => notifying && writes.unmute(notifying.id)}
      />
      <DeleteChannelDialog
        channel={deleting}
        onClose={() => setDeleting(null)}
      />
      <NewChannelSheet
        open={creatingIn !== undefined}
        onClose={() => setCreatingIn(undefined)}
        categories={categories}
        startCategoryId={creatingIn ?? null}
        onCreated={onOpen}
      />
    </>
  );

  return {
    entriesFor,
    sectionEntriesFor,
    newChannel: () => setCreatingIn(null),
    node,
  };
}

/**
 * A channel's notification levels, then how long to mute it for, or the
 * mute that is running and a way to end it. Picking is the commit, and
 * closes the sheet.
 */
function NotificationSheet({
  channel,
  state,
  onClose,
  onPick,
  onMute,
  onUnmute,
}: {
  channel: MenuChannel | null;
  state: ReturnType<typeof channelNotificationState> | null;
  onClose: () => void;
  onPick: (level: ChannelNotificationPick) => void;
  onMute: (ms: number) => void;
  onUnmute: () => void;
}) {
  const levels: PickerOption<ChannelNotificationPick>[] = state
    ? state.levels.map((level) => ({
        value: level.value,
        label: level.label,
        detail: level.detail,
      }))
    : [];
  const done = (act: () => void) => () => {
    onClose();
    act();
  };
  return (
    <Sheet
      open={channel !== null}
      onClose={onClose}
      title={CHANNEL_NOTIFICATIONS_LABEL}
    >
      {state ? (
        <>
          <PickerList<ChannelNotificationPick>
            value={state.picked}
            options={levels}
            onPick={(level) => {
              onClose();
              if (level !== state.picked) onPick(level);
            }}
          />
          {state.mutedUntil ? (
            <Group>
              <Row
                size="compact"
                lead={
                  <Symbol
                    name="notifications"
                    size="small"
                    tint={color.textMuted}
                  />
                }
                title={END_MUTE_LABEL}
                meta={state.mutedLabel ?? undefined}
                onOpen={done(onUnmute)}
              />
            </Group>
          ) : state.muteLengths.length > 0 ? (
            <>
              <SectionHeader title={MUTE_FOR_A_WHILE_LABEL} />
              <Group>
                {state.muteLengths.map((length) => (
                  <Row
                    key={length.key}
                    size="compact"
                    lead={
                      <Symbol
                        name="hours"
                        size="small"
                        tint={color.textMuted}
                      />
                    }
                    title={length.label}
                    onOpen={done(() => onMute(length.ms))}
                  />
                ))}
              </Group>
            </>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}
