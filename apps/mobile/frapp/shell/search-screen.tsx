import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  JUMP_RECENT_LIMIT,
  JUMP_UNREAD_LIMIT,
  SETTINGS_SEARCH_COPY,
  SEARCH_MIN_QUERY_LENGTH,
  buildFindResults,
  jumpModeOf,
  rankChannelMatches,
  searchSettings,
  settingEntryById,
  useChannelJump,
  useCurrentUser,
  useDebouncedValue,
  RESOURCES_WORDS,
  useFindDocuments,
  useSearch,
  useSettingsPages,
  isSettingsPageBuilt,
  withHomeHints,
  type FindFilter,
  type FindGroup,
  type FindResult,
} from "@repo/hooks";
import {
  SEARCH_WORDS,
  SHELL_WORDS,
  askAboutLabel,
  askAboutSuffix,
  can,
  hasShellPlace,
  lookedInLine,
  newCountLabel,
  nothingForLine,
  searchPlaceholder,
} from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { readRecentChannels } from "@/lib/chat/last-channel";
import { useAskAccess } from "../ask/ask-access";
import { useOpenAsk } from "../ask/ask-open";
import { openNewSetting } from "../settings/settings-list";
import { color, size, space, text, timing } from "../theme";
import { Chip } from "../ui/chip";
import { SearchField } from "../ui/field";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard } from "../ui/states";
import { Symbol, type SymbolName } from "../ui/symbol";
import { Wordmark } from "../ui/wordmark";
import { asRoute } from "@/lib/href";
import {
  PLACE_PATHS,
  TABS,
  channelPath,
  eventPath,
  isTabPath,
  personPath,
  resourceFilePath,
} from "./places";
import { useShellAccess } from "./use-shell-access";
import { useShellNav } from "./use-shell-nav";

/** The kinds search finds, in the order its chips and its results show. */
const KINDS: readonly {
  group: FindGroup;
  label: string;
  symbol: SymbolName;
}[] = [
  { group: "Channels", label: SEARCH_WORDS.channels, symbol: "channel" },
  { group: "Settings", label: SEARCH_WORDS.settings, symbol: "settings" },
  { group: "Messages", label: SEARCH_WORDS.messages, symbol: "chat" },
  { group: "Members", label: SEARCH_WORDS.people, symbol: "profile" },
  { group: "Events", label: SEARCH_WORDS.events, symbol: "event" },
  { group: "Documents", label: SEARCH_WORDS.documents, symbol: "document" },
];

function Lead({ symbol }: { symbol: SymbolName }) {
  return <Symbol name={symbol} tint={color.textMuted} />;
}

/**
 * Search (R10Phones, "Search" and "Search, typed"; R15Shell for nothing
 * found): its own screen, opened from Chat. It is never empty: before
 * anything is typed it lists the channels opened last and the ones with
 * something new. A letter or two narrows the channels; from three letters
 * the chapter is searched, and the chips narrow the results to one kind.
 *
 * What it finds and how it ranks them is `@repo/hooks` (`useChannelJump`,
 * `useSearch`, `buildFindResults`), the same as web's search and the
 * current app's. A result opens the channel, message, member, event,
 * setting or file itself (falling back to its tab when an id is absent).
 *
 * A miss repeats the word and says what was looked through, with no
 * advice. Someone who may use Frapp Intelligence is offered the question as
 * the last row, so a search always leads somewhere.
 *
 * Documents (3C4, #7296) are matched here, as on web, over the library
 * Resources reads (`searchResources`), read once there are three letters
 * to look for; a result opens the file in Resources' viewer. Named in the PR as
 * not built, as on web: counts on the chips, and "Show all" under a kind. The board's Cancel beside the field
 * is the back arrow every pushed screen draws (P7.1).
 */
export function SearchScreen() {
  const router = useRouter();
  const open = useShellNav();
  const [typed, setTyped] = useState("");
  const [filter, setFilter] = useState<FindFilter>("All");
  const { chapter, permissions, access, council } = useShellAccess();
  const askAccess = useAskAccess();
  const { chapterId } = useAuthSession();
  const userId = (useCurrentUser().data as { id?: string } | undefined)?.id;

  const [recentIds, setRecentIds] = useState<string[]>([]);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    void readRecentChannels(userId, chapterId).then((ids) => {
      if (live) setRecentIds(ids);
    });
    return () => {
      live = false;
    };
  }, [userId, chapterId]);
  const jump = useChannelJump(recentIds);

  const { mode, letters } = jumpModeOf(typed, SEARCH_MIN_QUERY_LENGTH);
  const query = useDebouncedValue(letters, timing.searchDebounce);
  // The search endpoint is a chapter route that reads the roster: without
  // the grant, or in a council's space, only channels are found.
  const searches = !council && can("members:view", permissions);
  const running =
    searches && mode === null && query.length >= SEARCH_MIN_QUERY_LENGTH;
  const search = useSearch(running ? query : "");

  const hasCalendar = hasShellPlace("calendar", access);
  const hasResources = hasShellPlace("resources", access);
  const hiddenGroups = useMemo(() => {
    const hidden = new Set<FindGroup>(["Backwork"]);
    // A council's few settings are on the web, with no search (#5933).
    if (council) hidden.add("Settings");
    if (!searches) {
      hidden.add("Members");
      hidden.add("Messages");
      hidden.add("Events");
    } else if (!hasCalendar) {
      hidden.add("Events");
    }
    if (!hasResources) hidden.add("Documents");
    return hidden;
  }, [searches, hasCalendar, council, hasResources]);
  const kinds = KINDS.filter((kind) => !hiddenGroups.has(kind.group));

  // Settings are found with no wait for the server, by the Settings lists'
  // own index and rule (3F, #6456), named by where they live there.
  const settingsContext = useSettingsPages("phone").context;
  const settings = useMemo(
    () =>
      mode === null && !hiddenGroups.has("Settings")
        ? // A setting only the web dashboard changes says so, as the
          // Settings lists' rows do.
          withHomeHints(searchSettings(letters, settingsContext)).map(
            // A built page opens here whatever today's phone screen had
            // (`SettingRow`'s rule), so its new entries never say "web".
            (match) =>
              match.opensHere || isSettingsPageBuilt(match.entry.home.page)
                ? match
                : { ...match, hint: SETTINGS_SEARCH_COPY.onWeb },
          )
        : [],
    [mode, letters, settingsContext, hiddenGroups],
  );

  // The library is read only once there is something to look for in it.
  const looksInFiles =
    hasResources && mode === null && query.length >= SEARCH_MIN_QUERY_LENGTH;
  const files = useFindDocuments(query, looksInFiles);
  const documents = files.documents;

  const results = useMemo<FindResult[]>(
    () =>
      mode === null
        ? buildFindResults({
            query: letters,
            filter,
            channels: jump.channels,
            payload: running ? search.data?.payload : undefined,
            settings,
            hiddenGroups,
            documents,
          })
        : [],
    [
      mode,
      letters,
      filter,
      jump.channels,
      running,
      search.data,
      settings,
      hiddenGroups,
      documents,
    ],
  );
  const lettersMatches = useMemo(
    () =>
      mode === "letters"
        ? rankChannelMatches(jump.findChannels, letters, JUMP_UNREAD_LIMIT)
        : [],
    [mode, letters, jump.findChannels],
  );

  // A result opens its screen over the tabs with replace (a tab fallback is
  // reached by going down to them), so search is not left in the stack under
  // what it found.
  const openChannel = (channelId: string | null, messageId?: string | null) => {
    if (channelId) {
      router.replace(asRoute(channelPath(channelId, messageId ?? undefined)));
    } else {
      open(TABS.chat.path);
    }
  };
  const openResult = (result: FindResult) => {
    const target = result.target;
    if (target.type === "setting") {
      const entry = settingEntryById(target.settingId);
      if (entry) {
        openNewSetting(router, entry, { chapterFeatures: !council, open });
      }
    } else if (target.type === "channel") {
      openChannel(target.channelId);
    } else if (target.type === "message") {
      openChannel(target.channelId, target.messageId);
    } else if (target.type === "member") {
      // The member's card over the Directory (`memberPath`), taking
      // Search's place; yours is your Profile tab (#7546), gone down to
      // instead.
      const path = target.userId
        ? personPath(target.userId, userId)
        : PLACE_PATHS.directory;
      if (isTabPath(path)) open(path);
      else router.replace(asRoute(path));
    } else if (target.type === "event") {
      if (target.eventId) router.replace(asRoute(eventPath(target.eventId)));
      else open(PLACE_PATHS.calendar);
    } else if (target.type === "document") {
      router.replace(asRoute(resourceFilePath(target.documentId)));
    }
  };

  const openAsk = useOpenAsk();
  const mayAsk = askAccess === "yes";
  const askAbout = () => {
    // Starts a new thread with the searched words in Ask's field (#8548).
    openAsk({ words: letters, mode: "replace" });
  };
  // The typed words have reached the search but the debounce hasn't let
  // them go yet: still on the way, never a miss.
  const settling = searches && mode === null && query !== letters;
  const waiting =
    (settling || (running && search.isFetching) || files.loading) &&
    results.length === 0;
  const failed = running && search.isError && results.length === 0;
  const filesFailed = files.failed && results.length === 0;
  const missed =
    mode !== "lists" &&
    !waiting &&
    results.length === 0 &&
    lettersMatches.length === 0 &&
    !failed &&
    !filesFailed;
  const recent = jump.recent.slice(0, JUMP_RECENT_LIMIT);
  const unread = jump.unread.slice(0, JUMP_UNREAD_LIMIT);

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={SHELL_WORDS.chat}
          thing={SHELL_WORDS.search}
          field={
            <SearchField
              autoFocus
              onWash
              value={typed}
              onChange={setTyped}
              placeholder={searchPlaceholder(chapter?.name)}
            />
          }
        />
      }
    >
      {kinds.length > 1 ? (
        <View style={styles.chips}>
          <Chip
            label={SEARCH_WORDS.all}
            pressed={filter === "All"}
            onPress={() => setFilter("All")}
          />
          {kinds.map((kind) => (
            <Chip
              key={kind.group}
              label={kind.label}
              pressed={filter === kind.group}
              onPress={() =>
                setFilter(filter === kind.group ? "All" : kind.group)
              }
            />
          ))}
        </View>
      ) : null}
      <View style={styles.groups}>
        {mode === "lists" && recent.length > 0 ? (
          <View>
            <SectionHeader title={SEARCH_WORDS.recent} />
            <Group>
              {recent.map((channel) => (
                <Row
                  key={channel.id}
                  size="compact"
                  lead={<Lead symbol="channel" />}
                  title={channel.name ?? ""}
                  meta={jump.categoryOf(channel) || undefined}
                  onOpen={() => openChannel(channel.id)}
                />
              ))}
            </Group>
          </View>
        ) : null}
        {mode === "lists" && unread.length > 0 ? (
          <View>
            <SectionHeader title={SEARCH_WORDS.unread} />
            <Group>
              {unread.map((channel) => {
                const counts = jump.countsFor(channel.id);
                const count = counts
                  ? counts.mentionCount || counts.unreadCount
                  : 0;
                return (
                  <Row
                    key={channel.id}
                    size="compact"
                    emphasis="unread"
                    lead={<Lead symbol="channel" />}
                    title={channel.name ?? ""}
                    trailing={
                      count > 0 ? (
                        <Text style={styles.trailing}>
                          {newCountLabel(count)}
                        </Text>
                      ) : undefined
                    }
                    onOpen={() => openChannel(channel.id)}
                  />
                );
              })}
            </Group>
          </View>
        ) : null}
        {lettersMatches.length > 0 ? (
          <Group>
            {lettersMatches.map((channel) => (
              <Row
                key={channel.id}
                size="compact"
                lead={<Lead symbol="channel" />}
                title={channel.name ?? ""}
                meta={channel.category || undefined}
                onOpen={() => openChannel(channel.id)}
              />
            ))}
          </Group>
        ) : null}
        {kinds.map((kind) => {
          const rows = results.filter((result) => result.group === kind.group);
          return rows.length === 0 ? null : (
            <View key={kind.group}>
              <SectionHeader title={kind.label} />
              <Group>
                {rows.map((result) => (
                  <Row
                    key={result.id}
                    size={result.hint ? "base" : "compact"}
                    lead={<Lead symbol={kind.symbol} />}
                    title={result.label}
                    meta={result.hint}
                    onOpen={() => openResult(result)}
                  />
                ))}
              </Group>
            </View>
          );
        })}
        {waiting ? (
          <Text accessibilityLiveRegion="polite" style={styles.waiting}>
            {SEARCH_WORDS.searching}
          </Text>
        ) : null}
        {failed ? (
          <ErrorCard
            title={SEARCH_WORDS.failed}
            error={search.error}
            retrying={search.isFetching}
            onRetry={() => void search.refetch()}
          />
        ) : null}
        {filesFailed ? (
          <ErrorCard
            title={RESOURCES_WORDS.cantLoad}
            error={files.error}
            retrying={files.retrying}
            onRetry={files.retry}
          />
        ) : null}
        {missed ? (
          <View style={styles.missed}>
            <Text style={styles.missedTitle}>{nothingForLine(letters)}</Text>
            <Text style={styles.missedLine}>
              {lookedInLine(
                // Under three letters only channel names are looked
                // through; the search itself waits for the third.
                (mode === "letters"
                  ? kinds.filter((kind) => kind.group === "Channels")
                  : kinds
                )
                  .filter((kind) => filter === "All" || kind.group === filter)
                  .map((kind) => kind.label),
              )}
            </Text>
          </View>
        ) : null}
        {mayAsk && mode !== "lists" ? (
          <Group>
            <Row
              size="base"
              title={askAboutLabel(letters)}
              titleNode={
                <View style={styles.askRow}>
                  <Wordmark role="body" />
                  <Text style={styles.askSuffix} numberOfLines={1}>
                    {askAboutSuffix(letters)}
                  </Text>
                </View>
              }
              trailing={
                <Symbol name="open" size="small" tint={color.textFaint} />
              }
              onOpen={askAbout}
            />
          </Group>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[2],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[3],
  },
  groups: { gap: space[4] },
  askRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
  },
  askSuffix: { flex: 1, ...text("body"), color: color.textMuted },
  trailing: { ...text("meta"), color: color.textMuted },
  waiting: {
    ...text("label"),
    color: color.textMuted,
    textAlign: "center",
    paddingVertical: space[6],
  },
  missed: {
    alignItems: "center",
    gap: space[1],
    paddingHorizontal: size.screenInset,
    paddingVertical: space[8],
  },
  missedTitle: { ...text("body", "semibold"), color: color.text },
  missedLine: { ...text("meta"), color: color.textMuted, textAlign: "center" },
});
