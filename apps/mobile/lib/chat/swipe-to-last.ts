import { useCallback, useEffect, useRef, useState } from "react";
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { lastChannelLandingId, type LandingChannel } from "@repo/hooks";
import { readLastChannel } from "@/lib/chat/last-channel";

/**
 * Swiping left on the Chats list brings back the conversation the member last
 * had open, at the place they left it and with its draft, the way Discord's
 * phone app swipes between the channel list and the open channel (#6641,
 * Winston's pick). `spec/ui/mobile/screens.md` § Chats owns the behavior.
 *
 * The conversation is the one `writeLastChannel` keeps per device for the
 * launch jump, so a channel hidden, deleted or no longer visible since is not
 * brought back, and with none the swipe does nothing.
 */

/** How far the finger moves left before the swipe claims the touch. */
export const SWIPE_ACTIVATE_PX = 24;
/** Vertical movement that hands the touch to the list's scroll instead. */
export const SWIPE_VERTICAL_SLOP_PX = 16;
/** How far left a slow drag must end to count. */
export const SWIPE_DISTANCE_PX = 72;
/** How fast a short flick must move left to count, in points per second. */
export const SWIPE_VELOCITY = 600;

/** Whether a finished horizontal pan is a swipe forward (leftward). */
export function isSwipeForward(end: {
  translationX: number;
  velocityX: number;
}): boolean {
  if (end.translationX >= 0) return false;
  return (
    -end.translationX >= SWIPE_DISTANCE_PX ||
    (-end.translationX >= SWIPE_ACTIVATE_PX && -end.velocityX >= SWIPE_VELOCITY)
  );
}

/** The spoken name of the action that does what the swipe does. */
export function returnToLabel(name: string, isDirect: boolean): string {
  return isDirect ? `Return to ${name}` : `Return to #${name}`;
}

/**
 * The conversation the swipe brings back, read each time chat home comes into
 * view (the thread writes it on its own focus, so it is current by then).
 */
export function useLastConversation({
  viewerId,
  chapterId,
  channels,
}: {
  viewerId: string | null;
  chapterId: string | null;
  channels: readonly LandingChannel[];
}): string | null {
  const [stored, setStored] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!viewerId) return;
      let current = true;
      void readLastChannel(viewerId, chapterId).then((id) => {
        if (current) setStored(id);
      });
      return () => {
        current = false;
      };
    }, [viewerId, chapterId]),
  );
  return viewerId ? lastChannelLandingId(channels, stored) : null;
}

/*
  Where the member left each conversation, for this app session: the inverted
  list's offset from the newest message. Kept in memory only; a new launch
  opens a thread at its newest message as before.
*/
const offsets = new Map<string, number>();

/** Under this, the member was at the newest message: open there. */
const AT_LATEST_PX = 48;

export function rememberThreadOffset(channelId: string, offset: number): void {
  if (offset < AT_LATEST_PX) offsets.delete(channelId);
  else offsets.set(channelId, offset);
}

/** The offset to bring a conversation back at, or `null` for the newest. */
export function threadOffsetFor(channelId: string): number | null {
  return offsets.get(channelId) ?? null;
}

/** How long a brought-back thread waits for its rows before it settles. */
export const RESUME_SETTLE_MS = 1500;

type OffsetList = {
  scrollToOffset: (params: { offset: number; animated?: boolean }) => void;
};

/**
 * The thread's half: it keeps where the member is as they scroll, leaves it
 * here when the thread goes out of view, and, opened by the swipe
 * (`resume`), scrolls back to it once enough rows are drawn to hold it. A
 * drag of the member's own, or `RESUME_SETTLE_MS` without the rows, ends the
 * wait (the second still goes to the place, as near as the list can).
 */
export function useThreadPlace<L extends OffsetList>({
  channelId,
  resume,
  listRef,
}: {
  channelId: string | null;
  resume: boolean;
  listRef: { current: L | null };
}) {
  // Read once, on the channel the thread opened on: the thread reuses its
  // screen across a switch, and only the first channel was brought back.
  const [pending] = useState(() => {
    const offset = resume && channelId ? threadOffsetFor(channelId) : null;
    return offset === null ? null : { channelId, offset };
  });
  const pendingRef = useRef(pending);
  const viewportRef = useRef(0);
  const offsetRef = useRef(0);
  const channelRef = useRef(channelId);

  // A switch to another channel starts at its newest message, so neither the
  // old channel's place nor its wait carries over. Effects run after the
  // focus cleanup below has left the old channel's place.
  useEffect(() => {
    if (channelRef.current === channelId) return;
    channelRef.current = channelId;
    offsetRef.current = 0;
    pendingRef.current = null;
  }, [channelId]);

  const settle = useCallback(() => {
    const place = pendingRef.current;
    if (!place || place.channelId !== channelRef.current) return;
    pendingRef.current = null;
    listRef.current?.scrollToOffset({ offset: place.offset, animated: false });
  }, [listRef]);

  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(settle, RESUME_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [pending, settle]);

  // Left on blur (back to the list, or a screen over the thread) and on a
  // switch to another channel.
  useFocusEffect(
    useCallback(
      () => () => {
        if (channelId) rememberThreadOffset(channelId, offsetRef.current);
      },
      [channelId],
    ),
  );

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      offsetRef.current = event.nativeEvent.contentOffset.y;
    },
    [],
  );
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    viewportRef.current = event.nativeEvent.layout.height;
  }, []);
  const onContentSizeChange = useCallback(
    (_width: number, height: number) => {
      const place = pendingRef.current;
      if (!place || viewportRef.current <= 0) return;
      if (height - viewportRef.current >= place.offset) settle();
    },
    [settle],
  );
  const onScrollBeginDrag = useCallback(() => {
    pendingRef.current = null;
  }, []);

  return { onScroll, onLayout, onContentSizeChange, onScrollBeginDrag };
}

/** Test seam: a fresh app session. */
export function resetThreadOffsetsForTests(): void {
  offsets.clear();
}
