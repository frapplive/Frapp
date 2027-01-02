import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { countsAsUnsaved } from "@repo/chat-core/unsaved-work";
import { useChannelOnScreen } from "./channel-on-screen";
import { claimViewedChannel, settleViewedChannel } from "./chat-activity";
import { chatQuietSince } from "./chat-feed";
import {
  adoptStampArrival,
  newMessagesMark,
  readArrival,
  readStampArrival,
  type NewMessagesMark,
  type StampArrival,
  type UnreadArrival,
} from "./new-messages";
import {
  holdChannelUnread,
  isChannelHeldUnread,
  releaseChannelUnread,
} from "./read-cursor";
import { useAllUnread } from "./shared-conversations";
import { useMarkChannelRead, useMarkMessageUnread } from "./use-chat";
import { hasUnreadChannelNotifications } from "./use-notifications";

/**
 * How long a conversation is in front before it counts as read (#8804). One
 * passed through on the way to another is not read, and costs no request.
 */
export const READ_SETTLE_MS = 500;

/**
 * How far before the last stamp an arrival still has leaving stamp again. The
 * push worker writes a message's notification a moment after the message, so
 * the stamp that read the message can land before the row it should clear.
 */
const ARRIVAL_SLACK_MS = 10_000;

/**
 * The open conversations Mark unread was pressed in. Loading the app again
 * would open them, and read them, so the app doesn't do that by itself
 * meanwhile.
 */
const leftUnread = new Set<string>();
countsAsUnsaved(() => leftUnread.size > 0);

/**
 * The read cursor of one open conversation, as both apps' new chat moves it
 * (`spec/behavior/chat/README.md` § Read receipts): staying on it for
 * {@link READ_SETTLE_MS} stamps it read, a message landing after that is
 * stamped by the app-wide realtime binding (`claimViewedChannel`), and leaving
 * stamps it again unless there is nothing left to clear: the live feed vouches
 * that no message arrived since (`chatQuietSince`), and the bell holds no
 * unread row for it, such as a reaction's. Mark unread holds the channel so
 * nothing stamps it until it is opened again: something opened over it and
 * closed (its own pane in a narrow window, a file, Settings) is no opening.
 *
 * Each visit's first stamp asks what it replaced (`previous`, #6081):
 * `stamped` is that answer, the arrival the server counted before the visit,
 * which says where {@link useConversationOpenMark} puts the line.
 *
 * `onUnreadError` reports a Mark unread the server refused, in each app's
 * own toast.
 *
 * `active` is whether the conversation is on screen. Web's stays mounted
 * under what covers it and the phone's under a screen pushed over it, so it
 * claims and stamps as it comes on screen, and releases and stamps as it
 * leaves (`claimViewedChannel`). The same flag says whether its pushes go out
 * ({@link useChannelOnScreen}), marked unread or not.
 */
export function useConversationReadCursor(
  channelId: string,
  onUnreadError: (error: unknown) => void,
  active = true,
) {
  const markReadMutation = useMarkChannelRead();
  const stamp = markReadMutation.mutate;
  const stampAsync = markReadMutation.mutateAsync;
  const unread = useMarkMessageUnread();
  const queryClient = useQueryClient();
  const [stamped, setStamped] = useState<
    (StampArrival & { channelId: string }) | null
  >(null);
  /** The conversation stamped last, which a later visit comes back to. */
  const visited = useRef<string | null>(null);
  /** Marked unread here, until it is opened again. */
  const [heldIn, setHeldIn] = useState<string | null>(null);
  if (heldIn !== null && heldIn !== channelId) setHeldIn(null);
  const held = heldIn === channelId;
  useEffect(() => {
    if (!held) return;
    leftUnread.add(channelId);
    return () => void leftUnread.delete(channelId);
  }, [held, channelId]);
  useChannelOnScreen(channelId, active);
  useEffect(() => {
    if (!active || held) return;
    let current = true;
    /** When this visit's stamp went out, once it has landed. */
    let stampedAt: number | null = null;
    let settled = false;
    releaseChannelUnread(channelId);
    const settle = setTimeout(() => {
      settled = true;
      if (isChannelHeldUnread(channelId)) return;
      settleViewedChannel(channelId);
      const back = visited.current === channelId;
      visited.current = channelId;
      const sentAt = Date.now();
      stampAsync({ id: channelId, previous: true })
        .then((answer) => {
          stampedAt = sentAt;
          const arrival = readStampArrival(answer, channelId);
          if (current && arrival) setStamped({ channelId, arrival, back });
        })
        // A failed stamp is the mutation's to report; the visit keeps its
        // counts, and leaving tries again.
        .catch(() => {});
    }, READ_SETTLE_MS);
    const releaseViewed = claimViewedChannel(channelId, { settled: false });
    return () => {
      current = false;
      clearTimeout(settle);
      releaseViewed();
      if (!settled || isChannelHeldUnread(channelId)) return;
      if (
        stampedAt !== null &&
        chatQuietSince(channelId, stampedAt - ARRIVAL_SLACK_MS) &&
        !hasUnreadChannelNotifications(queryClient, channelId)
      ) {
        return;
      }
      stamp(channelId);
    };
  }, [channelId, active, held, stamp, stampAsync, queryClient]);
  const markRead = useCallback(() => {
    setHeldIn(null);
    releaseChannelUnread(channelId);
    stamp(channelId);
  }, [channelId, stamp]);
  const unreadAsync = unread.mutateAsync;
  const reportUnread = useRef(onUnreadError);
  useEffect(() => {
    reportUnread.current = onUnreadError;
  }, [onUnreadError]);
  const markUnread = useCallback(
    (messageId: string) => {
      holdChannelUnread(channelId);
      setHeldIn(channelId);
      unreadAsync(messageId).catch((error: unknown) =>
        reportUnread.current(error),
      );
    },
    [channelId, unreadAsync],
  );
  return {
    markRead,
    markUnread,
    stamped: stamped?.channelId === channelId ? stamped : null,
  };
}

/**
 * Where the "New" line goes: what the unread count said as the conversation
 * opened, taken once as it does, so the open's own stamp moves nothing. When
 * those counts mark nothing (they were missing, or a reload's first counts
 * answered after the stamp and already count the channel read), the opening
 * stamp's answer stands in (`stamped`, `adoptStampArrival`, #6081), and the
 * line lands where the server says the first unread was. Come back to after
 * something was over it, it is where that visit's stamp says, when messages
 * arrived meanwhile.
 *
 * Another object is another visit to the timeline: it opens on the line again,
 * and brings back one marked as read. So with nothing new to mark, whichever
 * read answers next leaves it the same object.
 */
export function useConversationOpenMark(
  channelId: string,
  stamped: StampArrival | null = null,
): NewMessagesMark | null {
  const counts = useAllUnread();
  const [taken, setTaken] = useState<{
    channelId: string;
    arrival: UnreadArrival | null;
  } | null>(null);
  const held = taken?.channelId === channelId ? taken : null;
  // Counts that come after the stamp's answer are not what it opened on.
  const counted =
    held || stamped || counts.data === undefined
      ? (held?.arrival ?? null)
      : readArrival(counts.data, channelId);
  const arrival = stamped ? adoptStampArrival(counted, stamped) : counted;
  if (held ? held.arrival !== arrival : stamped || counts.data !== undefined) {
    setTaken({ channelId, arrival });
  }
  return useMemo(() => newMessagesMark(arrival), [arrival]);
}
