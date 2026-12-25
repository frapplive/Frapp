import { useState } from "react";
import {
  useCurrentUser,
  useMyChatTimeout,
  useNeedsYou,
  useNotifications,
  useOwnAvatarTint,
  useWarmAskSuggestions,
} from "@repo/hooks";
import { useWarmPlace } from "@repo/hooks/place-reads";
import { useShellLook } from "@repo/hooks/shell-look";
import { useChatTabCounts } from "@repo/hooks/tab-counts";
import {
  BAR_WORDS,
  CHAPTER_TAB_WORDS,
  TAB_COUNT_WORDS,
} from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { size } from "@repo/theme/phone";
import { useMayAsk } from "../ask/ask-access";
import { WithMark } from "../ask/wordmark";
import { Bar, type BarPlace } from "../ui/bar";
import { BAR_TALL } from "../ui/bar-foot";
import type { DrawnBar } from "../ui/bar-host";
import { Face } from "../ui/face";
import { useUi } from "../ui/provider";
import { isTabPath, TAB_KEYS, TABS, type TabKey } from "./places";
import { ShellPanel } from "./shell-panel";
import { useHomeReads } from "./use-home-reads";
import { useBarNav } from "./use-shell-nav";

/**
 * The shell's bar (#9140, #9142): Chapter, Chat, Calendar, Notifications and
 * Profile, with the
 * line to ask or find anything and the button of the screen in front over
 * them. It is drawn once, over the whole stack (`BarHost`), so it stays where
 * it is from tab to tab. A page opened from there turns it into one row, with
 * Back first and what that page asks for in it (`BarAsks`).
 *
 * The line reads "Ask Frapp Intelligence" for someone who has it, by the
 * screen's own answer (`useMayAsk`), and Search for everyone else. A press
 * opens the bar into its panel (`ShellPanel`). What someone typed there and
 * left waits on the line, as a message half written does.
 *
 * A place is drawn only for someone who has it (`shellPlaces`): a chapter
 * with events off, or a council's space, has no Calendar, and a council's
 * first place is named Council. Profile shows the member's own face.
 *
 * Counts (#8300, #9142): Chapter wears what needs the member, their own late
 * tasks among it, Chat the pings in channels and the conversations with
 * something new, and Notifications what is unread. A channel that is only
 * unread adds nothing, and Calendar and Profile wear none.
 */
export function ShellBar({
  place: current,
  toPlace,
  away,
  folded,
  onUnfold,
  guard,
  ...asked
}: DrawnBar) {
  const { main, leave, screen } = asked;
  const go = useBarNav(away ? null : screen);
  const warmPlace = useWarmPlace();
  const { screenReader } = useUi();
  // As this phone last saw them until the live answers land (#8691).
  const { places, access } = useShellLook();
  const mayAsk = useMayAsk() === "yes" && access.kind !== "council";
  const warmAsks = useWarmAskSuggestions();
  // Its panels, each with the screen it was opened on and the tab that is on
  // or over: one waits under a page that covers it (#9064), where the line
  // opens another, and leaving for another tab closes them.
  const [open, setOpen] = useState<
    readonly { screen: string; on: string | null }[]
  >([]);
  const here = open.filter(({ on }) => on === current);
  if (here.length < open.length) setOpen(here);
  const { chapterId } = useAuthSession();
  const [left, setLeft] = useState({ chapterId, words: "" });
  // One chapter's half-typed question isn't another's.
  const typed = left.chapterId === chapterId ? left.words : "";
  const user = useCurrentUser().data as
    | { id?: string; display_name?: string | null; avatar_url?: string | null }
    | undefined;
  const tint = useOwnAvatarTint();
  const chat = useChatTabCounts();
  // The member's own timeout and mutes (#8299), read once for the shell, as
  // web's shell does, so a channel opens with its composer or its held box
  // already known. The bar stays mounted under every pushed screen.
  useMyChatTimeout();
  const { tasks, events } = useHomeReads();
  const waiting = useNeedsYou({ tasks, events })?.rows.length ?? 0;
  const notices = (useNotifications().data ?? []) as {
    read_at?: string | null;
  }[];
  const unread = notices.filter((notice) => !notice.read_at).length;
  const forThem = chat.pings + chat.conversations;
  const counts: Partial<Record<TabKey, BarPlace<TabKey>["count"]>> = {
    chapter: { value: waiting, spoken: TAB_COUNT_WORDS.waiting(waiting) },
    chat: { value: forThem, spoken: TAB_COUNT_WORDS.new(forThem) },
    notifications: { value: unread, spoken: TAB_COUNT_WORDS.unread(unread) },
  };

  const tabs: BarPlace<TabKey>[] = TAB_KEYS.filter((key) => {
    const place = TABS[key].place;
    return place === null || places.includes(place);
  }).map((key) => ({
    key,
    label:
      key === "chapter" && access.kind === "council"
        ? CHAPTER_TAB_WORDS.council
        : TABS[key].label,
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
  return (
    <>
      <Bar
        line={{
          words: mayAsk
            ? [
                <WithMark key="whole" words={BAR_WORDS.ask} size="label" />,
                BAR_WORDS.askShort,
              ]
            : [BAR_WORDS.search, null],
          typed,
          symbol: mayAsk ? undefined : "search",
          label: mayAsk ? BAR_WORDS.askOrSearch : BAR_WORDS.search,
          onPress: () =>
            setOpen([
              ...open.filter((panel) => panel.screen !== screen),
              { screen, on: current },
            ]),
          // Its questions start loading as the finger lands (#7607).
          onPressIn: mayAsk ? warmAsks : undefined,
        }}
        {...asked}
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
      {open.map((panel) => (
        <ShellPanel
          key={panel.screen}
          from={short || leave ? size.barRow : BAR_TALL}
          mayAsk={mayAsk}
          main={main?.track ?? main?.label ?? null}
          typed={[typed, (words) => setLeft({ chapterId, words })]}
          onClose={() => setOpen((all) => all.filter((each) => each !== panel))}
          // A tab is under this page, so going there takes the page away.
          onOpen={(path) =>
            isTabPath(path) ? guard(() => go(path)) : go(path)
          }
        />
      ))}
    </>
  );
}
