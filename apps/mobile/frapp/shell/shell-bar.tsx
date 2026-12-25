import { useState } from "react";
import { StyleSheet, Text } from "react-native";
import {
  useCurrentUser,
  useMyChatTimeout,
  useOwnAvatarTint,
} from "@repo/hooks";
import { useWarmPlace } from "@repo/hooks/place-reads";
import { useShellLook } from "@repo/hooks/shell-look";
import { useChatTabCounts, useDueTaskCount } from "@repo/hooks/tab-counts";
import { BAR_WORDS, TAB_COUNT_WORDS } from "@repo/validation";
import { color, size, text } from "@repo/theme/phone";
import { useMayAsk } from "../ask/ask-access";
import { WithMark } from "../ask/wordmark";
import { Bar, type BarPlace } from "../ui/bar";
import { BAR_TALL } from "../ui/bar-foot";
import type { DrawnBar } from "../ui/bar-host";
import { Face } from "../ui/face";
import { useUi } from "../ui/provider";
import { TAB_KEYS, TABS, type TabKey } from "./places";
import { ShellPanel } from "./shell-panel";
import { useBarNav } from "./use-shell-nav";

/**
 * The shell's bar (#9140): Chat, Calendar, Messages and Profile, with the
 * line to ask or find anything and the button of the screen in front over
 * them. It is drawn once, over the whole stack (`BarHost`), so it stays where
 * it is from tab to tab; a pushed screen sends it below the edge.
 *
 * The line reads "Ask Frapp Intelligence" for someone who has it, by the
 * screen's own answer (`useMayAsk`), and Search for everyone else. A press
 * opens the bar into its panel (`ShellPanel`).
 *
 * A place is drawn only for someone who has it (`shellPlaces`): a chapter
 * with events off, or a council's space, has no Calendar. Profile shows the
 * member's own face.
 *
 * Counts (#8300; Paul, 2026-12-19): Chat wears the pings in the chapter's
 * channels, Calendar the member's own tasks overdue or due today, and
 * Messages the conversations with something new. A channel that is only
 * unread adds nothing, and Profile wears none.
 */
export function ShellBar({
  place: current,
  main,
  toPlace,
  away,
  folded,
  onUnfold,
}: DrawnBar) {
  const open = useBarNav(!away);
  const warmPlace = useWarmPlace();
  const { screenReader } = useUi();
  // As this phone last saw them until the live answers land (#8691).
  const { places, access } = useShellLook();
  const mayAsk = useMayAsk() === "yes" && access.kind !== "council";
  const [opened, setOpened] = useState(false);
  const user = useCurrentUser().data as
    | { id?: string; display_name?: string | null; avatar_url?: string | null }
    | undefined;
  const tint = useOwnAvatarTint();
  const chat = useChatTabCounts();
  // The member's own timeout and mutes (#8299), read once for the shell, as
  // web's shell does, so a channel opens with its composer or its held box
  // already known. The bar stays mounted under every pushed screen.
  useMyChatTimeout();
  const due = useDueTaskCount({ enabled: places.includes("calendar") });
  const counts: Partial<Record<TabKey, BarPlace<TabKey>["count"]>> = {
    chat: { value: chat.pings, spoken: TAB_COUNT_WORDS.pings(chat.pings) },
    calendar: { value: due, spoken: TAB_COUNT_WORDS.due(due) },
    messages: {
      value: chat.conversations,
      spoken: TAB_COUNT_WORDS.new(chat.conversations),
    },
  };

  const tabs: BarPlace<TabKey>[] = TAB_KEYS.filter((key) => {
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

  // One a screen reader is on never folds: its places would go from under it.
  const short = folded && !screenReader;
  const words = (line: string) => (
    <Text style={styles.line} numberOfLines={1}>
      {mayAsk ? <WithMark words={line} size="label" /> : line}
    </Text>
  );

  return (
    <>
      <Bar
        line={{
          full: words(mayAsk ? BAR_WORDS.ask : BAR_WORDS.search),
          short: words(mayAsk ? BAR_WORDS.askShort : BAR_WORDS.search),
          symbol: mayAsk ? undefined : "search",
          label: mayAsk ? BAR_WORDS.askOrSearch : BAR_WORDS.search,
          onPress: () => setOpened(true),
        }}
        main={main}
        places={tabs}
        current={shown}
        onPlace={toPlace}
        // The place starts loading as the finger lands (#7607).
        onPlacePressIn={(key) => {
          const place = TABS[key].place;
          if (place && key !== current) warmPlace(place);
        }}
        folded={short}
        onUnfold={onUnfold}
        away={away}
      />
      {opened && !away ? (
        <ShellPanel
          from={short ? size.barRow : BAR_TALL}
          mayAsk={mayAsk}
          main={main?.label ?? null}
          onClose={() => setOpened(false)}
          onOpen={open}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  line: { ...text("label"), color: color.textMuted },
});
