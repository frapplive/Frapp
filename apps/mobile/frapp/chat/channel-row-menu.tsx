import { useMemo, useState, type ReactNode } from "react";
import {
  CHANNEL_DETAILS_LABEL,
  CHANNEL_NOTIFICATIONS_LABEL,
  COPY_CHANNEL_LINK_LABEL,
  DELETE_CHANNEL_LABEL,
  EDIT_CHANNEL_LABEL,
  MARK_AS_READ_LABEL,
  channelNotificationState,
  channelRowActions,
  newChannelHereLabel,
  useChannelNotificationPreferences,
  useChannelNotificationWrites,
  useMarkChannelRead,
  usePermissionList,
  useSetChannelPinned,
  useSidebarPinsKnown,
  useSidebarPreferences,
  type ChannelRowActionKey,
  type ChapterCategoryRow,
} from "@repo/hooks";
import {
  CONVERSATION_MENU_WORDS,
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
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import { color } from "../theme";
import { membersPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { DeleteChannelDialog } from "./delete-channel-dialog";
import { NewChannelSheet } from "./new-channel-sheet";

/** A channel, as far as its menu reads it. */
type MenuChannel = {
  id: string;
  name: string;
  type: string;
  category_id?: string | null;
  hidden?: boolean;
};

/**
 * A channel's own menu on the Chat tab (#7833; Paul, 12-10 and 12-13), a
 * long press on its row, with the rows and order of web's right click
 * (`channelRowActions`, shared): Mark as read while it's unread, pin to the
 * top, Notifications (with what it does now under it), its details, Copy
 * link; then, for whoever may manage channels, Edit, New channel in that
 * category and Delete, red and last. Notifications opens a sheet of its
 * levels and the mute lengths, where web opens a submenu. Details and Edit
 * open the channel's details screen, where an officer changes it in place.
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
  /** Opens New channel in no category: the + over the list. */
  newChannel: () => void;
  node: ReactNode;
} {
  const nav = useShellNav();
  const levels = useChannelNotificationPreferences();
  const writes = useChannelNotificationWrites(() =>
    toast({ line: SIDE_PANE_WORDS.notificationsFailed }),
  );
  const { pinnedIds } = useSidebarPreferences();
  const pinsKnown = useSidebarPinsKnown();
  const setPinned = useSetChannelPinned({
    onError: () => toast({ line: SIDE_PANE_WORDS.pinToTopFailed }),
  }).mutate;
  const markRead = useMarkChannelRead().mutate;
  const permissions = usePermissionList();

  const [notifying, setNotifying] = useState<MenuChannel | null>(null);
  const [deleting, setDeleting] = useState<MenuChannel | null>(null);
  const [creatingIn, setCreatingIn] = useState<string | null | undefined>(
    undefined,
  );
  const categoryName = useMemo(() => {
    const names = new Map(categories.map((each) => [each.id, each.name]));
    return (id: string | null | undefined) => (id ? names.get(id) : null);
  }, [categories]);

  const stateOf = (channelId: string) =>
    channelNotificationState(
      levels.data?.find((each) => each.channel_id === channelId),
    );

  function entriesFor(channel: MenuChannel): MenuEntry[] {
    const notify = stateOf(channel.id);
    const pinned = pinsKnown ? pinnedIds.has(channel.id) : null;
    const { member, officer } = channelRowActions({
      channel,
      unread: isUnread(channel.id),
      pinned,
      permissions,
      surface: { copyLink: true, edit: true, details: true, newChannel: true },
    });
    const details = () => nav(membersPath(channel.id));
    const build: Record<ChannelRowActionKey, () => MenuEntry | null> = {
      "mark-read": () => ({
        label: MARK_AS_READ_LABEL,
        icon: "done",
        onSelect: () => markRead(channel.id),
      }),
      notifications: () => ({
        label: CHANNEL_NOTIFICATIONS_LABEL,
        icon: "notifications",
        detail: notify.mutedLabel ?? notify.nowLabel ?? undefined,
        disabled: !notify.known,
        onSelect: () => setNotifying(channel),
      }),
      "toggle-pin": () => ({
        label: pinned
          ? CONVERSATION_MENU_WORDS.unpinFromTop
          : CONVERSATION_MENU_WORDS.pinToTop,
        icon: pinned ? "unpinFromTop" : "pinToTop",
        onSelect: () => setPinned({ channelId: channel.id, pinned: !pinned }),
      }),
      details: () => ({
        label: CHANNEL_DETAILS_LABEL,
        icon: "details",
        onSelect: details,
      }),
      "copy-link": () => ({
        label: COPY_CHANNEL_LINK_LABEL,
        icon: "link",
        onSelect: () =>
          copyText(
            channelLinkUrl(webAppOrigin(), channel.id),
            MESSAGE_MENU_WORDS.linkCopied,
          ),
      }),
      // Channels are never hidden from here: that's a direct conversation's.
      hide: () => null,
      edit: () => ({
        label: EDIT_CHANNEL_LABEL,
        icon: "edit",
        onSelect: details,
      }),
      "new-channel": () => ({
        label: newChannelHereLabel(categoryName(channel.category_id) ?? null),
        icon: "plus",
        onSelect: () => setCreatingIn(channel.category_id ?? null),
      }),
      // In the filter menu over the list (#7696).
      arrange: () => null,
      delete: () => ({
        label: DELETE_CHANNEL_LABEL,
        icon: "delete",
        danger: true,
        onSelect: () => setDeleting(channel),
      }),
    };
    const rows = (keys: readonly ChannelRowActionKey[]) =>
      keys.flatMap((key) => {
        const entry = build[key]();
        return entry ? [entry] : [];
      });
    const memberRows = rows(member);
    const officerRows = rows(officer);
    return officerRows.length > 0
      ? [...memberRows, "separator", ...officerRows]
      : memberRows;
  }

  const node = (
    <>
      <NotificationSheet
        channel={notifying}
        state={notifying ? stateOf(notifying.id) : null}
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

  return { entriesFor, newChannel: () => setCreatingIn(null), node };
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
