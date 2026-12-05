import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { claimViewedChannel } from "./chat-activity";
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
import {
  useChannelUnreadCounts,
  useMarkChannelRead,
  useMarkMessageUnread,
} from "./use-chat";

/**
 * The read cursor of one open conversation, as both apps' new chat moves it
 * (`spec/behavior/chat/README.md` § Read Receipts): opening it stamps it
 * read, a message landing while it is on screen is stamped by the app-wide
 * realtime binding (`claimViewedChannel`), and leaving stamps it again. Mark
 * unread holds the channel so nothing stamps it until it is opened again.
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
  const release = useRef<(() => void) | null>(null);
  const [stamped, setStamped] = useState<{
    channelId: string;
    arrival: UnreadArrival | null;
  } | null>(null);
  useEffect(() => {
    if (!active) return;
    let current = true;
    releaseChannelUnread(channelId);
    stampAsync({ id: channelId, previous: true })
      .then((answer) => {
        if (current) {
          setStamped({
            channelId,
            arrival: readStampArrival(answer, channelId),
          });
        }
      })
      // A failed stamp is the mutation's to report; the visit keeps its counts.
      .catch(() => undefined);
    const releaseViewed = claimViewedChannel(channelId);
    release.current = releaseViewed;
    return () => {
      current = false;
      releaseViewed();
      release.current = null;
      if (!isChannelHeldUnread(channelId)) stamp(channelId);
    };
  }, [channelId, active, stamp, stampAsync]);
  const markRead = useCallback(() => {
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
 */
export function useConversationOpenMark(
  channelId: string,
  stamped: UnreadArrival | null = null,
): NewMessagesMark | null {
  const counts = useChannelUnreadCounts();
  const [taken, setTaken] = useState<{
    channelId: string;
    arrival: UnreadArrival | null;
  } | null>(null);
  if (counts.data !== undefined && taken?.channelId !== channelId) {
    setTaken({
      channelId,
      arrival: readArrival(counts.data, channelId) ?? {
        unread: 0,
        lastReadAt: null,
      },
    });
  }
  const counted = taken?.channelId === channelId ? taken.arrival : null;
  // Kept while it says the same, so the timeline's landing doesn't restart.
  return useMemo(
    () => newMessagesMark(adoptStampArrival(counted, stamped)),
    [counted, stamped],
  );
}
