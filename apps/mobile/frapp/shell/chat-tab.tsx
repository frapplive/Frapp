import { useListChapters } from "@repo/hooks";
import { SHELL_WORDS, chapterPageLabel } from "@repo/validation";
import { ChannelList } from "../chat/channel-list";
import { useNewFrappLaunchChannel } from "../chat/launch-channel";
import { IconButton } from "../ui/button";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { BellButton } from "./bell-button";
import { chapterPageHasRows } from "./chapter-page";
import { SHELL_PATHS, channelPath } from "./places";
import { useShellAccess } from "./use-shell-access";
import { useShellNav } from "./use-shell-nav";

/**
 * Chat, the tab the new Frapp opens on (R10Phones, "What opens first"): the
 * chapter's name as its title, then Search and the bell as round glass
 * buttons.
 *
 * The name opens the chapter's page, where today it opens a menu of two
 * (Paul, 2026-11-30, 11:50 AM). It is a door only while that page has
 * something on it; for a member with nothing behind it the name is a plain
 * title (R15Shell, "A member in one chapter").
 *
 * Under it, the chapter's channels (#6851); a channel opens pushed over the
 * tab, with the way back to the list. A launch into the new Frapp opens the
 * member's last channel over it, landing rather than sliding in (#7153).
 */
export function ChatTab() {
  const open = useShellNav();
  const { chapter, places } = useShellAccess();
  const memberships = useListChapters().data;
  const name = chapter?.name?.trim() || SHELL_WORDS.chat;
  const holding = useNewFrappLaunchChannel((channelId) =>
    open(channelPath(channelId, undefined, { landing: true })),
  );
  const door = chapterPageHasRows(
    places,
    Array.isArray(memberships) ? memberships.length : 0,
  );
  return (
    <Screen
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
        />
      }
    >
      <ChannelList
        holding={holding}
        onOpen={(channelId) => open(channelPath(channelId))}
      />
    </Screen>
  );
}
