import { useState } from "react";
import { useCurrentUser, useOwnAvatarTint } from "@repo/hooks";
import { Face } from "../ui/face";
import { GlassTabBar, type Tab } from "../ui/glass-tab-bar";
import { PlusSheet } from "./plus-sheet";
import { TAB_KEYS, TABS, type TabKey } from "./places";
import { useShellAccess } from "./use-shell-access";
import { useShellNav } from "./use-shell-nav";

/**
 * The shell's tab bar (R10Phones): Chat, Calendar, Messages and Profile on
 * the glass pill, and the plus beside it. It is the tab navigator's own bar
 * (`app/(app)/(frapp)/x/(tabs)/_layout.tsx`), so it stays where it is from
 * tab to tab (P4.4) and a pushed screen covers it.
 *
 * A tab is drawn only for someone who has its place (`shellPlaces`): a
 * chapter with events off, or a council's space, has no Calendar. Profile
 * shows the member's own face, as the board draws it. No tab wears a
 * count: the board draws none, and live counts are Stage 2's (#6450).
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
  const { places } = useShellAccess();
  const [plus, setPlus] = useState(false);
  const user = useCurrentUser().data as
    | { id?: string; display_name?: string | null; avatar_url?: string | null }
    | undefined;
  const tint = useOwnAvatarTint();

  const tabs: Tab<TabKey>[] = TAB_KEYS.filter((key) => {
    const place = TABS[key].place;
    return place === null || places.includes(place);
  }).map((key) => ({
    key,
    label: TABS[key].label,
    symbol: TABS[key].symbol,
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
        onPlus={() => setPlus(true)}
      />
      <PlusSheet open={plus} onClose={() => setPlus(false)} onOpen={open} />
    </>
  );
}
