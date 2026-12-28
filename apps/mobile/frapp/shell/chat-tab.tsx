import { useCallback, useMemo, useRef, useState } from "react";
import { type ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { UnreadJumpTarget } from "@repo/hooks/unread-jump";
import { useKeepHomeHeights } from "@/lib/launch/kept-shell-provider";
import { useUnreadJump } from "@/lib/chat/use-unread-jump";
import { usePermissionList } from "@repo/hooks";
import { HomePlacesProvider, useKeptHomePlaces } from "@repo/hooks/home-places";
import { NEW_ACTION_LABELS, MESSAGES_PAGE_WORDS, can } from "@repo/validation";
import { AwayCard } from "../chat/away-card";
import { useChannelList } from "../chat/channel-list";
import { NowOrNext } from "../chat/home-cards";
import { NotificationsCard } from "../chat/notifications-card";
import { PeopleStrip, PeopleStripComing } from "../chat/people-strip";
import { useSwipeToLast } from "../chat/swipe-to-last";
import { CouncilNotice } from "../council/council-notice";
import { space } from "@repo/theme/phone";
import { useFloatingBarRoom } from "@repo/ui/phone/bar-foot";
import { Header } from "../ui/header";
import { useUi } from "@repo/ui/phone/around";
import { UnreadPill } from "@repo/ui/phone/unread-pill";
import { Screen } from "../ui/screen";
import { useLandingThen } from "./land-in-app";
import { PLACE_PATHS, SHELL_PATHS, channelPath } from "./places";
import { useShellNav } from "./use-shell-nav";

/**
 * Chat, the tab the new Frapp opens on (#9142): what is on or next as a
 * ticket, then Messages, the door to every direct conversation, with the
 * newest of them as faces under it, then the chapter's channels (#6851). The
 * word beside the name says what the channels show. Threads sit under their
 * channels in the list, as Discord's do (#5277; Paul, 2026-12-17).
 *
 * A channel opens pushed over the tab, with the way back to the list, and
 * only when the member picks it: opening Frapp stops here, never in the
 * channel they had open last (`spec/ui/mobile/navigation.md` § Launch).
 *
 * A swipe left anywhere on the tab brings that conversation back at the
 * place the member left it (#7155, `chat/swipe-to-last.tsx`); with reduced
 * motion on it appears without the slide. A screen reader gets the same as
 * each row's "Return to" action.
 */
export function ChatTab() {
  const open = useShellNav();
  // A landing from outside the app's stack opens its page over the tab
  // (`land-in-app.ts`).
  useLandingThen(open);
  const homePlaces = useKeptHomePlaces(useKeepHomeHeights(), PARTS);
  // The list reads its places, so it is drawn inside them.
  return (
    <HomePlacesProvider value={homePlaces}>
      <ChatHome open={open} />
    </HomePlacesProvider>
  );
}

/** What is over the channels and holds its place (`home-places.ts`). */
const PARTS = ["now"] as const;

function ChatHome({ open }: { open: (path: string) => void }) {
  const { reduceMotion } = useUi();
  const swipe = useSwipeToLast(
    useCallback(
      (channelId: string) =>
        open(
          channelPath(channelId, undefined, {
            resume: true,
            still: reduceMotion,
          }),
        ),
      [open, reduceMotion],
    ),
  );
  // "Unread above" and "Unread below" (#7872): the list names its unread
  // rows, the screen reports its scroll, and the pill goes to the nearest.
  // The bar floats over the list's foot, so a row under it is out of view.
  const scrollRef = useRef<ScrollView | null>(null);
  const [targets, setTargets] = useState<UnreadJumpTarget[]>([]);
  const room = useFloatingBarRoom(true);
  const { top } = useSafeAreaInsets();
  const insets = useMemo(() => ({ top, bottom: room }), [top, room]);
  const unread = useUnreadJump({ targets, scrollRef, insets });
  const pills = (
    <>
      {unread.state.above ? (
        <View pointerEvents="box-none" style={[styles.pill, { top: space[2] }]}>
          <UnreadPill side="above" onPress={() => unread.jump("above")} />
        </View>
      ) : null}
      {unread.state.below ? (
        <View
          pointerEvents="box-none"
          style={[styles.pill, { bottom: room + space[2] }]}
        >
          <UnreadPill side="below" onPress={() => unread.jump("below")} />
        </View>
      ) : null}
    </>
  );
  const arranges = can("channels:manage", usePermissionList());
  const openChannel = (channelId: string) => open(channelPath(channelId));
  const { word, list } = useChannelList({
    onOpen: openChannel,
    onArrange: arranges ? () => open(SHELL_PATHS.arrangeChannels) : undefined,
    returnTo: swipe.returnTo,
    unreadJump: {
      onTargets: setTargets,
      refFor: unread.refFor,
      litKey: unread.litKey,
    },
    above: <PeopleStrip onOpen={openChannel} />,
    aboveComing: <PeopleStripComing />,
  });
  return swipe.area(
    <Screen
      bar={{
        main: {
          label: NEW_ACTION_LABELS.message,
          symbol: "compose",
          onPress: () => open(SHELL_PATHS.newMessage),
        },
      }}
      refreshable
      scrollRef={scrollRef}
      onScroll={unread.onScroll}
      overlay={pills}
      header={
        <>
          <NowOrNext onOpenPath={open} />
          <Header
            title={MESSAGES_PAGE_WORDS.title}
            onTitle={() => open(PLACE_PATHS.messages)}
            aside={<View style={styles.word}>{word}</View>}
          />
        </>
      }
    >
      <CouncilNotice />
      <AwayCard onOpenPath={open} />
      <NotificationsCard />
      {list}
    </Screen>,
  );
}

const styles = StyleSheet.create({
  /** Over the list's end, so no row under it moves. */
  pill: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 1,
  },
  // Words end at the screen's edge, where a bare symbol's touch area passes it.
  word: { marginRight: space[2.5] },
});
