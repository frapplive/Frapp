import { useCallback, useMemo, useRef, useState } from "react";
import type { ScrollView } from "react-native";
import type { UnreadJumpTarget } from "@repo/hooks/unread-jump";
import { useUnreadJump } from "@/lib/chat/use-unread-jump";
import { useListChapters, usePermissionList } from "@repo/hooks";
import {
  MORE_PANE_WORDS,
  SHELL_WORDS,
  can,
  chapterPageLabel,
} from "@repo/validation";
import { ChannelList } from "../chat/channel-list";
import { AwayCard, UpNext } from "../chat/home-cards";
import { useLaunchChannel } from "../chat/launch-channel";
import { useSwipeToLast } from "../chat/swipe-to-last";
import { UnreadPill } from "../chat/unread-pill";
import { space } from "../theme";
import { IconButton } from "../ui/button";
import { useFloatingBarRoom } from "../ui/glass-tab-bar";
import { Header } from "../ui/header";
import { useUi } from "../ui/provider";
import { Screen } from "../ui/screen";
import { BellButton } from "./bell-button";
import { chapterPageHasRows, useHasChapterSettings } from "./chapter-page";
import { useLandingThen } from "./land-in-app";
import { SHELL_PATHS, channelPath } from "./places";
import { useShellAccess } from "./use-shell-access";
import { useShellNav } from "./use-shell-nav";

/**
 * Chat, the tab the new Frapp opens on (R10Phones, "What opens first"): the
 * chapter's name as its title, then Search and the bell as round glass
 * buttons, and the member's own lists, Threads and Saved, behind the round
 * ⋯ beside them (#7871; Paul's pick 12-14, option B, as web's chat rail
 * opens with them).
 *
 * The name opens the chapter's page, where today it opens a menu of two
 * (Paul, 2026-11-30, 11:50 AM). It is a door only while that page has
 * something on it; for a member with nothing behind it the name is a plain
 * title (R15Shell, "A member in one chapter").
 *
 * Under it, the chapter's channels (#6851); a channel opens pushed over the
 * tab, with the way back to the list. A launch into the new Frapp opens the
 * member's last channel over it, landing rather than sliding in (#7153).
 *
 * A swipe left anywhere on the tab brings that conversation back at the
 * place the member left it (#7155, `chat/swipe-to-last.tsx`); with reduced
 * motion on it appears without the slide, as the launch jump does. A screen
 * reader gets the same as each row's "Return to" action.
 */
export function ChatTab() {
  const open = useShellNav();
  const { chapter, places } = useShellAccess();
  const memberships = useListChapters().data;
  const name = chapter?.name?.trim() || SHELL_WORDS.chat;
  // A landing from outside the app's stack opens its page over the tab
  // (`land-in-app.ts`), ahead of the launch jump.
  useLandingThen(open);
  const holding = useLaunchChannel((channelId) =>
    open(channelPath(channelId, undefined, { landing: true })),
  );
  const { reduceMotion } = useUi();
  const swipe = useSwipeToLast(
    useCallback(
      (channelId: string) =>
        open(
          channelPath(channelId, undefined, {
            resume: true,
            landing: reduceMotion,
          }),
        ),
      [open, reduceMotion],
    ),
  );
  // "Unread above" and "Unread below" (#7872): the list names its unread
  // rows, the screen reports its scroll, and the pill goes to the nearest.
  // The tab bar floats over the list's foot, so a row under it is out of view.
  const scrollRef = useRef<ScrollView | null>(null);
  const [targets, setTargets] = useState<UnreadJumpTarget[]>([]);
  const room = useFloatingBarRoom();
  const insets = useMemo(() => ({ top: 0, bottom: room }), [room]);
  const unread = useUnreadJump({ targets, scrollRef, insets });
  const pills = (
    <>
      {unread.state.above ? (
        <UnreadPill
          side="above"
          offset={space[2]}
          onPress={() => unread.jump("above")}
        />
      ) : null}
      {unread.state.below ? (
        <UnreadPill
          side="below"
          offset={room + space[2]}
          onPress={() => unread.jump("below")}
        />
      ) : null}
    </>
  );
  const arranges = can("channels:manage", usePermissionList());
  const chapterSettings = useHasChapterSettings();
  const door = chapterPageHasRows(
    places,
    Array.isArray(memberships) ? memberships.length : 0,
    chapterSettings,
  );
  return swipe.area(
    <Screen
      scrollRef={scrollRef}
      onScroll={unread.onScroll}
      overlay={pills}
      header={
        <Header
          title={name}
          onTitle={door ? () => open(SHELL_PATHS.chapter) : undefined}
          titleLabel={chapterPageLabel(chapter?.name)}
          search={
            <IconButton
              surface="glass"
              symbol="search"
              label={SHELL_WORDS.search}
              onPress={() => open(SHELL_PATHS.search)}
            />
          }
          action={
            <BellButton onPress={() => open(SHELL_PATHS.notifications)} />
          }
          more={[
            {
              label: MORE_PANE_WORDS.threads,
              icon: "conversations",
              onSelect: () => open(SHELL_PATHS.threads),
            },
            {
              label: MORE_PANE_WORDS.saved,
              icon: "save",
              onSelect: () => open(SHELL_PATHS.saved),
            },
          ]}
        />
      }
    >
      {/* Not while the launch may still open the last channel over the
          list: the list holds back for it, so the cards do too. */}
      {holding ? null : (
        <>
          <AwayCard onOpen={(channelId) => open(channelPath(channelId))} />
          <UpNext onOpenPath={open} />
        </>
      )}
      <ChannelList
        holding={holding}
        onOpen={(channelId) => open(channelPath(channelId))}
        onArrange={
          arranges ? () => open(SHELL_PATHS.arrangeChannels) : undefined
        }
        returnTo={swipe.returnTo}
        unreadJump={{
          onTargets: setTargets,
          refFor: unread.refFor,
          litKey: unread.litKey,
        }}
      />
    </Screen>,
  );
}
