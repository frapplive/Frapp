import { useState } from "react";
import {
  useCurrentUser,
  useMyChatTimeout,
  useOwnAvatarTint,
} from "@repo/hooks";
import { useWarmPlace } from "@repo/hooks/place-reads";
import { useShellLook } from "@repo/hooks/shell-look";
import { useChatTabCounts, useDueTaskCount } from "@repo/hooks/tab-counts";
import { TAB_COUNT_WORDS } from "@repo/validation";
import { Face } from "../ui/face";
import { GlassTabBar, type Tab } from "../ui/glass-tab-bar";
import { PlusSheet } from "./plus-sheet";
import { TAB_KEYS, TABS, type TabKey } from "./places";
import { useShellNav } from "./use-shell-nav";

/**
 * The shell's tab bar (R10Phones): Chat, Calendar, Messages and Profile on
 * the glass pill, and the plus beside it. It is the tab navigator's own bar
 * (`app/(app)/(tabs)/_layout.tsx`), so it stays where it is from
 * tab to tab and a pushed screen covers it.
 *
 * A tab is drawn only for someone who has its place (`shellPlaces`): a
 * chapter with events off, or a council's space, has no Calendar. Profile
 * shows the member's own face, as the board draws it.
 *
 * Counts (#8300; Paul, 2026-12-19): Chat wears the pings in the chapter's
 * channels, Calendar the member's own tasks overdue or due today, and
 * Messages the conversations with something new. A channel that is only
 * unread adds nothing, and Profile wears none.
 */
export function ShellTabBar({
  current,
  onTab,
}: {
  /** The route name of the tab in front. */
  current: string;
  onTab: (key: TabKey) => void;
}) {
  const open = useShellNav();
  const warmPlace = useWarmPlace();
  // As this phone last saw them until the live answers land (#8691).
  const { places } = useShellLook();
  // The tab New was opened on: it belongs to that one, and opens on another.
  const [plusOn, setPlusOn] = useState<string | null>(null);
  const user = useCurrentUser().data as
    | { id?: string; display_name?: string | null; avatar_url?: string | null }
    | undefined;
  const tint = useOwnAvatarTint();
  const chat = useChatTabCounts();
  // The member's own timeout and mutes (#8299), read once for the shell, as
  // web's shell does, so a channel opens with its composer or its held box
  // already known. The tab bar stays mounted under every pushed screen.
  useMyChatTimeout();
  const due = useDueTaskCount({ enabled: places.includes("calendar") });
  const counts: Partial<Record<TabKey, Tab<TabKey>["count"]>> = {
    chat: { value: chat.pings, spoken: TAB_COUNT_WORDS.pings(chat.pings) },
    calendar: { value: due, spoken: TAB_COUNT_WORDS.due(due) },
    messages: {
      value: chat.conversations,
      spoken: TAB_COUNT_WORDS.new(chat.conversations),
    },
  };

  const tabs: Tab<TabKey>[] = TAB_KEYS.filter((key) => {
    const place = TABS[key].place;
    return place === null || places.includes(place);
  }).map((key) => ({
    key,
    label: TABS[key].label,
    symbol: TABS[key].symbol,
    count: counts[key],
    glyph:
      key === "profile" && user?.id ? (
        <Face
          size="small"
          name={user.display_name ?? null}
          src={user.avatar_url ?? undefined}
          tint={tint}
        />
      ) : undefined,
  }));
  const shown = tabs.find((tab) => tab.key === current)?.key ?? null;

  return (
    <>
      <GlassTabBar
        tabs={tabs}
        current={shown}
        onTab={onTab}
        // The place starts loading as the finger lands (#7607).
        onTabPressIn={(key) => {
          const place = TABS[key].place;
          if (place && key !== current) warmPlace(place);
        }}
        onPlus={() => setPlusOn(current)}
      />
      <PlusSheet
        open={plusOn === current}
        onClose={() => setPlusOn(null)}
        onOpen={open}
      />
    </>
  );
}
