import { useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import {
  conversationTitle,
  useActiveChapterId,
  useChannels,
  useMemberDisplayNames,
  useViewerUserId,
  type LandingChannel,
} from "@repo/hooks";
import { isDirectChannel } from "@repo/validation";
import {
  isSwipeForward,
  returnToLabel,
  SWIPE_ACTIVATE_PX,
  SWIPE_VERTICAL_SLOP_PX,
  useLastConversation,
} from "@/lib/chat/swipe-to-last";
import { createSwipeClaim, SwipeClaimProvider } from "@/lib/swipe-claim";
import type { SpokenAction } from "../ui/row";

/** A conversation, as far as the swipe reads it. */
type SwipeChannel = LandingChannel & {
  name: string;
  type: string;
  member_ids?: string[] | null;
};

/**
 * The new Frapp's swipe left on the Chat list (#7155): it brings back the
 * conversation the member last had open, at the place they left it and with
 * its draft, the way Discord's phone app swipes between the channel list and
 * the open channel. Today's Chats list has done so since #6641
 * (`spec/ui/mobile/screens.md` § s04), and this is that swipe carried over,
 * reading the same rule (`lib/chat/swipe-to-last.ts`): the conversation is
 * the one the launch jump would open, so one hidden, deleted or no longer
 * visible since is not brought back, and with none the swipe does nothing.
 * Swiping back to the list is the channel's own back gesture.
 *
 * `open` pushes the conversation; `resume` asks it to open at the member's
 * place. Returns the action a screen reader is offered on each row instead
 * ("Return to #Brothers"), or `null` with nothing to bring back.
 */
export function useSwipeToLast(open: (channelId: string) => void): {
  /** Spread on each row's `spokenActions`. */
  returnTo: SpokenAction | null;
  /** Wraps the screen the swipe covers. */
  area: (children: ReactNode) => ReactNode;
} {
  const viewerId = useViewerUserId();
  const chapterId = useActiveChapterId();
  const channelsQuery = useChannels();
  const channels = useMemo(
    () =>
      Array.isArray(channelsQuery.data)
        ? (channelsQuery.data as SwipeChannel[])
        : [],
    [channelsQuery.data],
  );
  const { byId } = useMemberDisplayNames();
  const lastId = useLastConversation({ viewerId, chapterId, channels });
  const returnTo = useMemo<SpokenAction | null>(() => {
    const channel = lastId
      ? channels.find((candidate) => candidate.id === lastId)
      : undefined;
    if (!channel) return null;
    const direct = isDirectChannel(channel);
    // A direct conversation goes by the name Messages shows it by.
    const name = direct
      ? conversationTitle(channel, viewerId, byId)
      : channel.name;
    return {
      label: returnToLabel(name, direct),
      onSelect: () => open(channel.id),
    };
  }, [lastId, channels, viewerId, byId, open]);

  // Once the pan takes the touch, the row it started on must not also open
  // (`lib/swipe-claim.ts`, #4615).
  const [claim] = useState(createSwipeClaim);
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        // Leftward only, and the touch goes back to the list's scroll as
        // soon as the finger moves up or down. A menu or a sheet draws in
        // the layer over the screen, outside this area, so it never sees
        // their touches.
        .enabled(returnTo !== null)
        .activeOffsetX(-SWIPE_ACTIVATE_PX)
        .failOffsetX(SWIPE_ACTIVATE_PX)
        .failOffsetY([-SWIPE_VERTICAL_SLOP_PX, SWIPE_VERTICAL_SLOP_PX])
        .runOnJS(true)
        .onBegin(() => claim.begin())
        .onStart(() => claim.claim())
        .onEnd((event, success) => {
          if (success && isSwipeForward(event)) returnTo?.onSelect();
        })
        .onFinalize(() => claim.release()),
    [returnTo, claim],
  );
  return {
    returnTo,
    area: (children) => (
      <SwipeClaimProvider value={claim}>
        <GestureDetector gesture={gesture}>
          <View style={styles.area} collapsable={false} testID="swipe-to-last">
            {children}
          </View>
        </GestureDetector>
      </SwipeClaimProvider>
    ),
  };
}

const styles = StyleSheet.create({
  // The whole screen, under what floats over it.
  area: { flex: 1 },
});
