import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Gesture } from "react-native-gesture-handler";
import { lastChannelLandingId, type LandingChannel } from "@repo/hooks";
import { conversationLabel } from "@/lib/chat/channel-list";
import { readLastChannel } from "@/lib/chat/last-channel";
import type { SwipeClaim } from "@repo/ui/phone/swipe-claim";

/**
 * Swiping left on the Chats list brings back the conversation the member last
 * had open, at the place they left it and with its draft, the way Discord's
 * phone app swipes between the channel list and the open channel (#6641,
 * Winston's pick). `spec/ui/mobile/screens.md` § s04 Chat — channels
 * (landing) owns the behavior.
 *
 * The conversation is the one `writeLastChannel` keeps per device. One hidden,
 * deleted or no longer visible since is not brought back, and with none the
 * swipe does nothing. It is the only way back into it: opening Frapp stops on
 * Chat home (`spec/ui/mobile/navigation.md` § Launch).
 */

/** How far the finger moves left before the swipe claims the touch. */
const SWIPE_ACTIVATE_PX = 24;
/** Vertical movement that hands the touch to the list's scroll instead. */
const SWIPE_VERTICAL_SLOP_PX = 16;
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

/**
 * The swipe's pan, one for both Chat lists (today's and the new Frapp's).
 * It claims only a leftward drag and gives the touch back to the list's
 * scroll, pull to refresh and the rows' long press as soon as the finger
 * moves vertically. While it holds the touch, `claim` keeps the control it
 * started on from also pressing (`packages/ui/src/swipe-claim`). `onSwipe` runs on a
 * finished swipe forward.
 */
export function swipeToLastPan({
  enabled,
  claim,
  onSwipe,
}: {
  enabled: boolean;
  claim: SwipeClaim;
  onSwipe: () => void;
}) {
  return Gesture.Pan()
    .enabled(enabled)
    .activeOffsetX(-SWIPE_ACTIVATE_PX)
    .failOffsetX(SWIPE_ACTIVATE_PX)
    .failOffsetY([-SWIPE_VERTICAL_SLOP_PX, SWIPE_VERTICAL_SLOP_PX])
    .runOnJS(true)
    .onBegin(() => claim.begin())
    .onStart(() => claim.claim())
    .onEnd((event, success) => {
      if (success && isSwipeForward(event)) onSwipe();
    })
    .onFinalize(() => claim.release());
}

/** The spoken name of the action that does what the swipe does. */
export function returnToLabel(name: string, isDirect: boolean): string {
  return `Return to ${conversationLabel(name, isDirect)}`;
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
  Where the member left each conversation, for this app session: the message
  at the top of the screen, or nothing when the newest message was on screen.
  A message rather than a scroll offset, so what arrives while the member is
  on the list doesn't move it. Kept in memory only; a new launch opens a
  thread at its newest message as before.
*/
const places = new Map<string, string>();

export function rememberThreadPlace(
  channelId: string,
  messageId: string | null,
): void {
  if (messageId) places.set(channelId, messageId);
  else places.delete(channelId);
}

/** The message to bring a conversation back at, or `null` for the newest. */
export function threadPlaceFor(channelId: string): string | null {
  return places.get(channelId) ?? null;
}

/** How long a brought-back thread waits for its place's row to load. */
export const RESUME_SETTLE_MS = 1500;

/**
 * The thread's half. It keeps the message at the top of the screen as the
 * rows on screen change, leaves it here when the thread goes out of view, and,
 * opened by the swipe (`resume`), puts that message back at the top once its
 * row is loaded, at once and without a scroll to watch.
 *
 * A resumed open with a place owns where the thread lands, so `holdLanding`
 * keeps the New messages divider from also scrolling there
 * (`useNewMessages`), as a jump to one message does; the divider and its pill
 * still show, and the jump control says what arrived below. With no place
 * (the member was at the newest message) the open lands as any other does.
 *
 * The wait ends when the row is found, at the member's own drag, or after
 * {@link RESUME_SETTLE_MS} (a place paged out of the loaded history), and an
 * ended wait never scrolls, so nothing the member does after it is undone.
 */
export function useThreadPlace({
  channelId,
  resume,
  rowIds,
  jumpTo,
}: {
  channelId: string | null;
  resume: boolean;
  /** The thread's message ids in the list's order, newest first. */
  rowIds: readonly string[];
  /** Puts a message's row at the top of the screen, unanimated. */
  jumpTo: (messageId: string) => void;
}) {
  // Read once, on the channel the thread opened on: the thread reuses its
  // screen across a switch, and only the first channel was brought back.
  const [opened] = useState(() => {
    const anchor = resume && channelId ? threadPlaceFor(channelId) : null;
    return anchor ? { channelId, anchor } : null;
  });
  const pendingRef = useRef(opened);
  // Until the restore has run, the place is the one brought back: leaving
  // before it settles must not lose it.
  const placeRef = useRef<string | null>(opened?.anchor ?? null);
  const channelRef = useRef(channelId);

  // A switch to another channel starts at its newest message. Effects run
  // after the focus cleanup below has left the old channel's place.
  useEffect(() => {
    if (channelRef.current === channelId) return;
    channelRef.current = channelId;
    placeRef.current = null;
    pendingRef.current = null;
  }, [channelId]);

  useEffect(() => {
    const pending = pendingRef.current;
    if (!pending || pending.channelId !== channelId) return;
    if (!rowIds.includes(pending.anchor)) return;
    pendingRef.current = null;
    jumpTo(pending.anchor);
  }, [rowIds, channelId, jumpTo]);

  useEffect(() => {
    if (!opened) return;
    const timer = setTimeout(() => {
      pendingRef.current = null;
    }, RESUME_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [opened]);

  // Left on blur (back to the list, or a screen over the thread) and on a
  // switch to another channel.
  useFocusEffect(
    useCallback(
      () => () => {
        if (channelId) rememberThreadPlace(channelId, placeRef.current);
      },
      [channelId],
    ),
  );

  /**
   * The rows on screen, from the list's viewability report: whether the
   * newest is among them, and the message at the top. Ignored while the
   * restore is waiting, when the list still shows its newest rows.
   */
  const onViewable = useCallback(
    (newestOnScreen: boolean, topMessageId: string | null) => {
      if (pendingRef.current) return;
      placeRef.current = newestOnScreen ? null : topMessageId;
    },
    [],
  );
  const onScrollBeginDrag = useCallback(() => {
    pendingRef.current = null;
  }, []);

  return {
    holdLanding: opened !== null && opened.channelId === channelId,
    onViewable,
    onScrollBeginDrag,
  };
}

/** Test seam: a fresh app session. */
export function resetThreadPlacesForTests(): void {
  places.clear();
}
