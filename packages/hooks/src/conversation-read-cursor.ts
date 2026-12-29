import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { countsAsUnsaved } from "@repo/chat-core/unsaved-work";
import { claimViewedChannel, settleViewedChannel } from "./chat-activity";
import { chatQuietSince } from "./chat-feed";
import {
  adoptStampArrival,
  newMessagesMark,
  readArrival,
  readStampArrival,
  type NewMessagesMark,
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
 * The open conversation Mark unread was pressed in. Loading the app again
 * would open it, and read it, so the app doesn't do that by itself meanwhile.
 */
let leftUnread: string | null = null;
countsAsUnsaved(() => leftUnread !== null);

/**
 * The read cursor of one open conversation, as both apps' new chat moves it
 * (`spec/behavior/chat/README.md` § Read receipts): staying on it for
 * {@link READ_SETTLE_MS} stamps it read, a message landing after that is
 * stamped by the app-wide realtime binding (`claimViewedChannel`), and leaving
 * stamps it again unless there is nothing left to clear: the live feed vouches
 * that no message arrived since (`chatQuietSince`), and the bell holds no
 * unread row for it, such as a reaction's. Mark unread holds the channel so
 * nothing stamps it until it is opened again.
 *
 * The opening stamp asks what it replaced (`previous`, #6081): `stamped` is
 * that answer, the arrival the server counted before this visit, which
 * {@link useConversationOpenMark} falls back on when the counts the
 * conversation opened on mark nothing.
 *
 * `onUnreadError` reports a Mark unread the server refused, in each app's
 * own toast.
 *
 * `active` is whether the conversation is the one in front. Web's is
 * whenever it is mounted. The phone's screen stays mounted under one pushed
 * over it, so it passes its focus: it claims and stamps on focus and
 * releases and stamps on blur, as `claimViewedChannel` asks of a phone
 * thread (focus, not mount).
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
  const release = useRef<(() => void) | null>(null);
  const [stamped, setStamped] = useState<{
    channelId: string;
    arrival: UnreadArrival | null;
  } | null>(null);
  useEffect(() => {
    if (!active) return;
    let current = true;
    /** When this visit's stamp went out, once it has landed. */
    let stampedAt: number | null = null;
    let settled = false;
    releaseChannelUnread(channelId);
    const settle = setTimeout(() => {
      settled = true;
      if (isChannelHeldUnread(channelId)) return;
      settleViewedChannel(channelId);
      const sentAt = Date.now();
      stampAsync({ id: channelId, previous: true })
        .then((answer) => {
          stampedAt = sentAt;
          if (current) {
            setStamped({
              channelId,
              arrival: readStampArrival(answer, channelId),
            });
          }
        })
        // A failed stamp is the mutation's to report; the visit keeps its
        // counts, and leaving tries again.
        .catch(() => {});
    }, READ_SETTLE_MS);
    const releaseViewed = claimViewedChannel(channelId, { settled: false });
    release.current = releaseViewed;
    return () => {
      current = false;
      leftUnread = null;
      clearTimeout(settle);
      releaseViewed();
      release.current = null;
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
  }, [channelId, active, stamp, stampAsync, queryClient]);
  const markRead = useCallback(() => {
    leftUnread = null;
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
      leftUnread = channelId;
      release.current?.();
      release.current = null;
      unreadAsync(messageId).catch((error: unknown) =>
        reportUnread.current(error),
      );
    },
    [channelId, unreadAsync],
  );
  return {
    markRead,
    markUnread,
    stamped: stamped?.channelId === channelId ? stamped.arrival : null,
  };
}

/**
 * Where the "New" line goes: what the unread count said as the conversation
 * opened, taken once per visit, so the open's own stamp moves nothing. When
 * those counts mark nothing (they were missing, or a reload's first counts
 * answered after the stamp and already count the channel read), the opening
 * stamp's answer stands in (`stamped`, `adoptStampArrival`, #6081), and the
 * line lands where the server says the first unread was.
 *
 * Another object is another visit to the timeline: it opens on the line again,
 * and brings back one marked as read. So once there is a mark, whichever read
 * answers next leaves it the same object.
 */
export function useConversationOpenMark(
  channelId: string,
  stamped: UnreadArrival | null = null,
): NewMessagesMark | null {
  const counts = useAllUnread();
  const [taken, setTaken] = useState<{
    channelId: string;
    arrival: UnreadArrival | null;
  } | null>(null);
  if (counts.data !== undefined && taken?.channelId !== channelId) {
    setTaken({
      channelId,
      // Counts that come after the stamp's answer are not what it opened on.
      arrival: (stamped ? null : readArrival(counts.data, channelId)) ?? {
        unread: 0,
        lastReadAt: null,
      },
    });
  }
  const counted = taken?.channelId === channelId ? taken.arrival : null;
  const arrival = adoptStampArrival(counted, stamped);
  return useMemo(() => newMessagesMark(arrival), [arrival]);
}
