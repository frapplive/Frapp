import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { blockClearance } from "@repo/chat-core/blocks";
import { canChangeMessagePin } from "@repo/chat-core/message-actions";
import { cardLine } from "@repo/chat-core/message-marks";
import { pinnedByName } from "@repo/chat-core/pins";
import {
  chatMessagesKey,
  normalizeRow,
  type ChannelCache,
  type ChatMessage,
} from "@repo/chat-core/types";
import { formatDay } from "@repo/formatting";
import { SIDE_PANE_WORDS } from "@repo/validation";
import { usePinnedMessages } from "./use-chat";
import { useBlockedUserIds } from "./use-chat-safety";
import { useChatRowPeople } from "./use-chat-row-people";
import { useMemberDisplayNames } from "./use-members";
import { useViewerUserId } from "./use-user";

/**
 * A conversation's pinned messages, newest pin first, with what each one's
 * card says (`PinnedMessage` in `@repo/ui`), for web's pane and the phone's
 * screen. It lists every pin the conversation has, not only those in the part
 * already loaded. A pin from a member the viewer blocked is left out and
 * counted, never drawn (`sender_blocked`, the timeline's rule).
 *
 * People are named as their rows name them (`useChatRowPeople`). A pin says
 * only the day when no one can be named for it: one from before the server
 * kept the pinner, or a pinner the viewer blocked (`pinnedByName`).
 */
export function usePinnedList<Src>(input: {
  channelId: string;
  /** `channels:manage`: the viewer may pin and unpin here. */
  canManage: boolean;
  /** The chapter's audit log, where a pin may still be taken off. */
  isAuditLog: boolean;
  systemAvatar: () => Src;
}) {
  const { channelId, canManage, isAuditLog, systemAvatar } = input;
  const read = usePinnedMessages(channelId);
  const { refetch } = read;
  const loaded = useLoadedPins(channelId);
  const listed = useRef(loaded);
  useEffect(() => {
    if (listed.current === loaded) return;
    listed.current = loaded;
    void refetch();
  }, [loaded, refetch]);
  const { shown, hidden } = useMemo(() => {
    const rows = Array.isArray(read.data)
      ? (read.data as Parameters<typeof normalizeRow>[0][]).map(normalizeRow)
      : [];
    const live = rows.filter((message) => !message.is_deleted);
    return {
      shown: live.filter((message) => !message.sender_blocked),
      hidden: live.filter((message) => message.sender_blocked).length,
    };
  }, [read.data]);
  const viewerId = useViewerUserId();
  const blockList = useBlockedUserIds();
  const { chatNameFor } = useMemberDisplayNames();
  const people = useChatRowPeople({
    channelId,
    messages: shown,
    viewerId,
    systemAvatar,
  });
  const pinnedLine = (message: ChatMessage) => {
    const day = formatDay(message.pinned_at);
    if (!day) return null;
    const by = pinnedByName(message, viewerId, blockList, chatNameFor);
    return by
      ? SIDE_PANE_WORDS.pinnedByOn(by, day)
      : SIDE_PANE_WORDS.pinnedOn(day);
  };
  return {
    read,
    hidden,
    pins: shown.map((message) => ({
      message,
      author: people.authorOf(message),
      day: formatDay(message.created_at),
      pinned: pinnedLine(message),
      /** A card's one line, in place of words. */
      line: cardLine(message),
      forwarded: people.forwardOf(message, {
        ...blockList,
        cleared: blockClearance.snapshot(viewerId),
      }),
      canUnpin: canChangeMessagePin(message, canManage, isAuditLog),
    })),
  };
}

/**
 * The pinned messages the open conversation holds, by id, as a store. It is
 * asked on every change of any read, so the ids are found again only when this
 * conversation's messages changed.
 */
function loadedPins(queryClient: QueryClient, channelId: string) {
  const cache = queryClient.getQueryCache();
  let held: ChannelCache | undefined;
  let pins = "";
  return {
    subscribe: (tell: () => void) => cache.subscribe(tell),
    read: () => {
      const now = queryClient.getQueryData<ChannelCache>(
        chatMessagesKey(channelId),
      );
      if (now !== held) {
        held = now;
        pins = (now?.order ?? [])
          .filter((key) => {
            const message = now?.byId[key];
            return message?.is_pinned && !message.is_deleted;
          })
          .join(",");
      }
      return pins;
    },
  };
}

/**
 * When someone pins or unpins while the list is open, the conversation hears
 * of it, and the list is read again.
 */
function useLoadedPins(channelId: string): string {
  const queryClient = useQueryClient();
  const { subscribe, read } = useMemo(
    () => loadedPins(queryClient, channelId),
    [queryClient, channelId],
  );
  return useSyncExternalStore(subscribe, read, read);
}

export type Pin<Src> = ReturnType<typeof usePinnedList<Src>>["pins"][number];
