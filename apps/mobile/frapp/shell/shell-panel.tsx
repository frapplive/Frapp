import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  useAskSuggestions,
  useAskThreads,
  useCurrentUser,
  useFind,
} from "@repo/hooks";
import { useWarmPlace } from "@repo/hooks/place-reads";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  BAR_WORDS,
  NEW_ACTION_LABELS,
  SHELL_WORDS,
  type ShellPlace,
} from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { readRecentChannels } from "@/lib/chat/last-channel";
import {
  color,
  opacity,
  radius,
  size,
  space,
  text,
  timing,
} from "@repo/theme/phone";
import { ASK_SUGGESTION_HEIGHT } from "@repo/ui/phone/ask-suggestion";
import { AskSuggestions } from "../ask/ask-start";
import { IntelligenceMark, WithMark } from "@repo/ui/phone/intelligence-mark";
import { BarPanel } from "@repo/ui/phone/bar-panel";
import { pressTag } from "@repo/ui/phone/press-name";
import { Group } from "@repo/ui/phone/group";
import { Row, RowArrow } from "@repo/ui/phone/row";
import { useSays } from "@repo/ui/phone/says";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { phoneLinks } from "../settings/settings-rows";
import { useChapterDoors } from "./chapter-doors";
import { FindResults } from "./find-results";
import { newActionPath, useNewActionKeys } from "./new-actions";
import {
  NEW_ACTION_SYMBOLS,
  TABS,
  askThreadPath,
  askThreadsPath,
  isTabPath,
} from "./places";
import { useShellAccess } from "./use-shell-access";

/** The channels opened last on this phone, for a search with nothing typed. */
function useRecentChannelIds(): string[] {
  const { chapterId } = useAuthSession();
  const userId = (useCurrentUser().data as { id?: string } | undefined)?.id;
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    void readRecentChannels(userId, chapterId).then((read) => {
      if (live) setIds(read);
    });
    return () => {
      live = false;
    };
  }, [userId, chapterId]);
  return ids;
}

/**
 * The bar, open (#9140): one place to ask, find and start anything, from any
 * tab. Before anything is typed it holds what this member could ask right
 * now, the chapter's places and Settings, and what they can start that the
 * bar's own button doesn't. With words typed it is what a search finds, and
 * the arrow beside them asks Frapp Intelligence.
 *
 * Nothing is drawn that a member can't use. One without Frapp Intelligence
 * sees the channels opened last, where the questions would be.
 */
export function ShellPanel({
  from,
  mayAsk,
  main,
  typed,
  onClose,
  onOpen,
}: {
  /** The bar's height as it opened. */
  from: number;
  mayAsk: boolean;
  /** What the bar's own button does by name, which Start doesn't repeat. */
  main: string | null;
  /** What is typed, held by the bar, so leaving to check something keeps it. */
  typed: readonly [string, (words: string) => void];
  onClose: () => void;
  /** Opens a path, by the shell's rule (`useShellNav`). */
  onOpen: (path: string) => void;
}) {
  const { access } = useShellAccess();
  // As this phone last saw it until the live answer lands, as what can be
  // started is (`useNewActionKeys`).
  const council = useShellLook().access.kind === "council";
  const { startThread } = useAskThreads();
  const { suggestions, coming } = useAskSuggestions({ enabled: mayAsk });
  // What was still being read as the bar opened keeps its room, whatever
  // arrives, so nothing under it moves from under a thumb.
  const [room, setRoom] = useState(coming);
  if (coming > room) setRoom(coming);
  const doors = useChapterDoors();
  const warmPlace = useWarmPlace();
  const find = useFind({
    app: "phone",
    access,
    recentIds: useRecentChannelIds(),
    debounceMs: timing.searchDebounce,
    typed,
    links: phoneLinks(),
  });
  // Here, not in the results: they come with the first letter, and a line
  // that comes with them would count as already standing.
  useSays(find.waiting);
  const starts = useNewActionKeys().filter(
    (key) => NEW_ACTION_LABELS[key] !== main,
  );

  const done = () => {
    find.setTyped("");
    onClose();
  };
  const go = (path: string) => {
    done();
    onOpen(path);
  };
  // What a search found opens over the panel, so Back is among what else it
  // found. A tab is under it, so for one of those it closes.
  const openFound = (path: string) =>
    find.idle || isTabPath(path) ? go(path) : onOpen(path);
  const ask = (words: string, suggested: boolean) =>
    go(askThreadPath(startThread({ question: { words, suggested } })));
  const asking = () => ask(find.typed.trim(), false);

  return (
    <BarPanel
      label={mayAsk ? BAR_WORDS.askOrSearch : BAR_WORDS.search}
      from={from}
      onClose={(how) => (how === "x" ? done() : onClose())}
      field={{
        value: find.typed,
        onChange: find.setTyped,
        placeholder: mayAsk ? BAR_WORDS.askOrSearch : BAR_WORDS.search,
        symbol: mayAsk ? undefined : "search",
        send: mayAsk ? { label: BAR_WORDS.ask, onPress: asking } : null,
      }}
    >
      {find.idle ? (
        <View style={styles.groups}>
          {mayAsk ? (
            <View>
              <View style={styles.askHead}>
                <IntelligenceMark size="bodyLarge" />
                <LinkButton
                  label={BAR_WORDS.threads}
                  onPress={() => go(askThreadsPath(startThread()))}
                />
              </View>
              <View
                style={[
                  styles.asks,
                  { minHeight: room * ASK_SUGGESTION_HEIGHT },
                ]}
              >
                {coming > 0 ? (
                  <Skeleton label={BAR_WORDS.loadingAsks}>
                    {Array.from({ length: coming }, (_, at) => (
                      <SkeletonRow
                        key={at}
                        lead="none"
                        size="compact"
                        width="long"
                      />
                    ))}
                  </Skeleton>
                ) : null}
                <AskSuggestions
                  suggestions={suggestions}
                  onPick={(suggestion) =>
                    // A question can name a record someone else wrote, so it is
                    // sent as a suggestion; the one request holds none.
                    ask(suggestion.text, !suggestion.request)
                  }
                />
              </View>
            </View>
          ) : (
            <FindResults find={find} open={openFound} />
          )}
          <Tiles
            title={BAR_WORDS.goTo}
            tiles={[
              ...doors.places,
              ...(doors.settings ? [doors.settings] : []),
              {
                key: "settings",
                label: SHELL_WORDS.settings,
                symbol: "settings",
                // Your settings are on your Profile, under your card (#9149).
                path: TABS.profile.path,
              },
            ]}
            onPress={(tile) => go(tile.path)}
            onPressIn={(tile) => {
              if (tile.place) warmPlace(tile.place);
            }}
          />
          <Tiles
            title={BAR_WORDS.start}
            tiles={starts.map((key) => ({
              key,
              label: NEW_ACTION_LABELS[key],
              symbol: NEW_ACTION_SYMBOLS[key],
              path: newActionPath(key, council),
            }))}
            onPress={(tile) => go(tile.path)}
          />
        </View>
      ) : (
        <View style={styles.groups}>
          {mayAsk ? (
            <Group>
              <Row
                size="base"
                title={BAR_WORDS.ask}
                titleMark={<WithMark words={BAR_WORDS.ask} size="bodyLarge" />}
                track="Ask about a search"
                trailing={<RowArrow />}
                onOpen={asking}
              />
            </Group>
          ) : null}
          <FindResults find={find} open={openFound} />
        </View>
      )}
    </BarPanel>
  );
}

type Tile = {
  key: string;
  label: string;
  symbol: SymbolName;
  path: string;
  place?: ShellPlace;
};

/** Places to go or things to start, two to a line. */
function Tiles({
  title,
  tiles,
  onPress,
  onPressIn,
}: {
  title: string;
  tiles: readonly Tile[];
  onPress: (tile: Tile) => void;
  /** A finger has landed on it (`Row`'s `onPressIn`). */
  onPressIn?: (tile: Tile) => void;
}) {
  if (tiles.length === 0) return null;
  return (
    <View>
      <SectionHeader title={title} />
      <View style={styles.tiles}>
        {tiles.map((tile) => (
          <Pressable
            key={tile.key}
            {...pressTag(`${title}: ${tile.key}`)}
            accessibilityRole="button"
            accessibilityLabel={tile.label}
            onPress={() => onPress(tile)}
            onPressIn={onPressIn ? () => onPressIn(tile) : undefined}
            style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
          >
            <Symbol name={tile.symbol} tint={color.textMuted} />
            <Text style={styles.tileWord}>{tile.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  askHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: size.controlLarge,
  },
  // A row pads itself, so its words start at the panel's edge.
  asks: { marginHorizontal: -space[2] },
  tiles: { flexDirection: "row", flexWrap: "wrap" },
  tile: {
    width: "50%",
    minHeight: size.controlLarge,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingVertical: space[1],
    paddingRight: space[2],
    borderRadius: radius.control,
  },
  pressed: { opacity: opacity.pressed },
  tileWord: { flex: 1, ...text("label", "semibold"), color: color.text },
});
