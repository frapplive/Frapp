import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { TextInput } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import {
  buildFindResults,
  isSearchRunnable,
  settingEntryById,
  useActiveChapterId,
  useCurrentChapter,
  jumpListsEmpty,
  jumpModeOf,
  SEARCH_MIN_QUERY_LENGTH,
  useChannelJump,
  useSearch,
  useViewerUserId,
  type FindFilter,
  type FindGroup,
  type FindResult,
} from "@repo/hooks";
import { useDebouncedValue } from "@repo/hooks/use-debounced-value";
import { SETTINGS_SEARCH_COPY } from "@repo/hooks/settings-search";
import { ASK_COPY, isModuleEnabled, SECTION_NAMES } from "@repo/validation";
import { FilterChips, SearchField } from "@/components/filter-chips";
import { PressableRow } from "@/components/list-section";
import { SearchGlyph } from "@/components/control-glyphs";
import { PlaceEmptyState } from "@/components/place-empty-state";
import { EMPTY_STATE_HUE } from "@/lib/more/destination-hue";
import { FrappCrest } from "@/components/frapp-crest";
import { AskSheet } from "@/components/ask/ask-sheet";
import { useAiSurfaces } from "@/lib/ai/availability";
import { useChapterBranding } from "@/lib/chapter-branding";
import { selectionHaptic } from "@/lib/haptics";
import {
  openNotificationTarget,
  type NotificationTarget,
} from "@/lib/notifications/targets";
import { findTargetRoute } from "@/lib/search/find-route";
import { useIsCouncil } from "@/lib/tenant-kind";
import {
  openSetting,
  usePhoneSettingsSearch,
} from "@/lib/settings/settings-search";
import {
  readRecentSearches,
  withRecentSearch,
  writeRecentSearches,
} from "@/lib/search/recent-searches";
import { tint, useFrappTheme } from "@/lib/theme";
import { createSearchStyles } from "@/components/search/search-styles";
import { ChannelJumpList } from "@/components/search/channel-jump-list";
import { readRecentChannels } from "@/lib/chat/last-channel";
import { useShownMuteLevels } from "@/lib/chat/unread-first-paint";

/**
 * Search, the phone's own (#5139; Paul's pick of 2026-11-16, option A of
 * the proposal page https://claude.ai/artifact/BJHD8pewPWNQzpEzTt8KFW).
 *
 * Chat home's Search round pushes it (`app/(app)/search.tsx`, which draws
 * the shell around it). It opens with the field focused and
 * the keyboard up, so a tap and a few letters is the whole job, as Slack's
 * and iOS's search screens do. Before anything is typed it lists the
 * member's last few searches on this phone (`lib/search/recent-searches.ts`).
 *
 * **The rows are web's Find list** (`@repo/hooks` `buildFindResults`):
 * channels the member can read, members, messages and events, with the same
 * caps (five a group under All, all of them once a chip narrows it) and the
 * same words for a search that is still out, failed, timed out or found
 * nothing. A tap opens the thing (`lib/search/find-route.ts`) and keeps the
 * words as a recent search.
 *
 * **Every member has it.** Until #5139 the only search on the phone was the
 * list inside the Frapp Intelligence field (#4904), so a member without Ask had none.
 * For a member who has Ask, the list ends in one "Frapp Intelligence: …" row,
 * which opens the Ask sheet with the words in its field to send or change:
 * search may hand a question to Ask, but Ask no longer searches.
 *
 * **Settings** (2026-11-19) are the settings search's matches
 * (`lib/settings/settings-search.ts`), listed after Channels as on web; one
 * only web changes opens the dashboard in the browser.
 *
 * Backwork has no screen on the phone, so its group is never listed; Events
 * is listed only while the chapter has the module on, as on web.
 */

export const SEARCH_COPY = {
  title: SECTION_NAMES.search,
  placeholder: "Search your chapter",
  recent: "Recent",
  clearRecent: "Clear",
  searching: "Searching...",
  failed: "Search is unavailable right now. Try again in a moment.",
  timedOut: "Search took too long. Try a narrower term.",
  none: "No matches.",
  partial: (groups: readonly string[]) =>
    `Stopped looking in ${groups.join(", ")}. Results may be incomplete.`,
  partialUnnamed: "Some sources timed out. Results may be incomplete.",
  askAbout: (query: string) => `${ASK_COPY.name}: “${query}”`,
  /**
   * Nothing typed, nothing searched on this phone and no channel unread or
   * opened lately (#5574): what will show up here, in place of one line.
   */
  emptyTitle: "Your recent searches show up here",
  emptyBody: "Find channels, members, messages and events.",
} as const;

const DEBOUNCE_MS = 200;

/** Which group a timed-out search source fills (`x-search-timeout-sources`). */
const GROUP_FOR_SOURCE: Record<string, FindGroup> = {
  backwork: "Backwork",
  events: "Events",
  members: "Members",
  messages: "Messages",
};

/** `route` is null only for a setting that opens on the web dashboard. */
type SearchRow = FindResult & { route: NotificationTarget | null };

/** What the Search screen draws inside its shell. */
export function SearchScreen() {
  const { tokens } = useFrappTheme();
  const styles = useMemo(() => createSearchStyles(tokens), [tokens]);
  const router = useRouter();
  const { accent } = useChapterBranding();
  const hasAsk = useAiSurfaces().ask;

  const inputRef = useRef<TextInput>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FindFilter>("All");

  // The keyboard comes up with the screen. A frame later, so the push has
  // a field to focus on every platform.
  useEffect(() => {
    const id = setTimeout(() => inputRef.current?.focus(), 50);
    return () => clearTimeout(id);
  }, []);

  // ---- Recent searches ------------------------------------------------
  const viewerId = useViewerUserId();
  const chapterId = useActiveChapterId() ?? null;
  const [recent, setRecent] = useState<readonly string[]>([]);
  // Whether the stored searches have been read: until then an empty list is
  // unknown, not empty, so the first-visit state waits for it.
  const [recentRead, setRecentRead] = useState(false);
  useEffect(() => {
    if (!viewerId) return;
    let live = true;
    void readRecentSearches(viewerId, chapterId).then((stored) => {
      if (!live) return;
      setRecent(stored);
      setRecentRead(true);
    });
    return () => {
      live = false;
    };
  }, [viewerId, chapterId]);
  // Read, add, write: from what is stored, never from what is on screen,
  // which is empty until the first read answers. Adding to that would write
  // over the member's earlier searches on a slow cold start.
  const remember = useCallback(
    (words: string) => {
      if (!viewerId) return;
      void readRecentSearches(viewerId, chapterId).then((stored) => {
        const next = withRecentSearch(stored, words);
        writeRecentSearches(viewerId, chapterId, next);
        setRecent(next);
      });
    },
    [viewerId, chapterId],
  );
  const clearRecent = useCallback(() => {
    setRecent([]);
    if (viewerId) writeRecentSearches(viewerId, chapterId, []);
  }, [viewerId, chapterId]);

  // ---- Jump to a channel (#6053) --------------------------------------
  // The channels this phone opened lately, read when Search opens.
  const [recentChannelIds, setRecentChannelIds] = useState<readonly string[]>(
    [],
  );
  const [recentChannelsRead, setRecentChannelsRead] = useState(false);
  // Read each time Search comes into view: it stays mounted under the
  // thread it opens, and that channel is a recently opened one on return.
  useFocusEffect(
    useCallback(() => {
      if (!viewerId) return;
      let live = true;
      void readRecentChannels(viewerId, chapterId).then((stored) => {
        if (!live) return;
        setRecentChannelIds(stored);
        setRecentChannelsRead(true);
      });
      return () => {
        live = false;
      };
    }, [viewerId, chapterId]),
  );
  // The unread order and the mute mark read the levels as Chat's rows do
  // (#6649), saved levels and the tray's pushes included.
  const jump = useChannelJump(recentChannelIds, useShownMuteLevels());
  const { mode: jumpMode, letters: jumpLetters } = jumpModeOf(
    query,
    SEARCH_MIN_QUERY_LENGTH,
  );

  // ---- The search -----------------------------------------------------
  const typed = query.trim();
  // Nothing to list before a word is typed: no recent search, and no channel
  // unread or opened lately (`jumpListsEmpty`). Each is read first, since an
  // unread list is unknown, not empty. The screen says what will be here and
  // lists the chapter's channels as quick links instead (#5574).
  const firstVisit =
    typed === "" &&
    recentRead &&
    recent.length === 0 &&
    recentChannelsRead &&
    jumpListsEmpty(jump);
  const debounced = useDebouncedValue(typed, DEBOUNCE_MS);
  // A lone # or `#ab` is still Jump to a channel (#6053), not a search.
  const runnable = isSearchRunnable(typed) && jumpMode === null;
  const search = useSearch(debounced);
  const modules = useCurrentChapter().data?.enabled_modules;
  // Settings the member can change, by name or synonym (2026-11-19).
  const findSettings = usePhoneSettingsSearch();
  // A council's Chapter tab settings open on the web (#5933).
  const chapterFeatures = !useIsCouncil();

  const hiddenGroups = useMemo(() => {
    // Documents is the new look's (3C4, #7296), matched over a library
    // this Search doesn't read.
    const hidden = new Set<FindGroup>(["Backwork", "Documents"]);
    if (!isModuleEnabled(modules, "events")) hidden.add("Events");
    return hidden;
  }, [modules]);
  const chips = useMemo(
    () =>
      (
        [
          "All",
          "Channels",
          "Settings",
          "Members",
          "Messages",
          "Events",
        ] as const
      )
        .filter((group) => group === "All" || !hiddenGroups.has(group))
        .map((group) => ({ value: group, label: group })),
    [hiddenGroups],
  );
  // A chip for a group the chapter turned off reads as All.
  const shownFilter: FindFilter =
    filter !== "All" && hiddenGroups.has(filter) ? "All" : filter;

  // A search with no chapter to run in never starts, so it is not "nothing
  // found" either.
  const noChapter = chapterId === null;
  const settling =
    runnable &&
    !noChapter &&
    (debounced !== typed || search.isFetching || search.isPending);
  const rows = useMemo((): readonly SearchRow[] => {
    if (!runnable) return [];
    return buildFindResults({
      query: debounced,
      filter: shownFilter,
      // The jumpable channels with their category's name, so a row's hint
      // matches the jump rows'. No DM: its stored name isn't its row's.
      channels: jump.findChannels,
      payload: search.data?.payload,
      hiddenGroups,
      settings: findSettings(debounced),
    }).flatMap((result): SearchRow[] => {
      const route = findTargetRoute(result.target, { chapterFeatures });
      if (route) return [{ ...result, route }];
      // A setting only web changes is still listed, and opens the dashboard.
      return result.target.type === "setting"
        ? [{ ...result, route: null }]
        : [];
    });
  }, [
    runnable,
    debounced,
    shownFilter,
    jump.findChannels,
    search.data,
    hiddenGroups,
    findSettings,
    chapterFeatures,
  ]);

  // Web's rule (`find-dialog.tsx`): only a timeout in a group the member is
  // looking at counts, and one that cut a list short is said under the rows,
  // because "stopped looking" must never read as "found nothing"
  // (spec/behavior/search.md). Channels are matched here and never time out.
  const shownGroup = (group: FindGroup) =>
    !hiddenGroups.has(group) &&
    (shownFilter === "All" || shownFilter === group);
  const allTimedOut = search.data?.timedOutSources ?? [];
  const timedOutGroups = allTimedOut
    .map((source) => GROUP_FOR_SOURCE[source])
    .filter((group): group is FindGroup => !!group && shownGroup(group));
  // Channels and Settings are matched on the phone, so the server's timeout
  // or failure says nothing about them.
  const matchedHere = shownFilter === "Channels" || shownFilter === "Settings";
  const timedOut =
    allTimedOut.length > 0
      ? timedOutGroups.length > 0
      : (search.data?.timedOut ?? false) && !matchedHere;

  let status: string | null = null;
  // Below a search's minimum the channel matches stand in (#6053).
  if (typed !== "" && !runnable) status = null;
  else if (runnable && noChapter && !matchedHere) status = SEARCH_COPY.failed;
  else if (runnable && settling && rows.length === 0)
    status = SEARCH_COPY.searching;
  else if (runnable && search.isError && !matchedHere)
    status = SEARCH_COPY.failed;
  else if (runnable && !settling && rows.length === 0)
    status = timedOut ? SEARCH_COPY.timedOut : SEARCH_COPY.none;
  const partial =
    runnable && !settling && rows.length > 0 && timedOut
      ? timedOutGroups.length > 0
        ? SEARCH_COPY.partial(timedOutGroups)
        : SEARCH_COPY.partialUnnamed
      : null;

  const [browserFailed, setBrowserFailed] = useState(false);
  const open = (row: SearchRow) => {
    selectionHaptic();
    setBrowserFailed(false);
    // The rows are the settled search's, so its words are what led here.
    remember(debounced);
    if (row.route) {
      openNotificationTarget(router, row.route);
      return;
    }
    if (row.target.type === "setting") {
      const entry = settingEntryById(row.target.settingId);
      if (entry) {
        openSetting(router, entry, {
          chapterFeatures,
          onBrowserFailed: () => setBrowserFailed(true),
        });
      }
    }
  };

  const openJumpChannel = (channelId: string) => {
    const route = findTargetRoute(
      { type: "channel", channelId },
      { chapterFeatures },
    );
    if (!route) return;
    selectionHaptic();
    openNotificationTarget(router, route);
  };

  // ---- Handing the words to Ask ---------------------------------------
  const askRef = useRef<BottomSheetModal>(null);
  const [askDraft, setAskDraft] = useState<string | null>(null);
  useEffect(() => {
    if (askDraft !== null) askRef.current?.present();
  }, [askDraft]);

  return (
    <>
      <SearchField
        inputRef={inputRef}
        value={query}
        onChangeText={setQuery}
        placeholder={SEARCH_COPY.placeholder}
        accessibilityLabel={SEARCH_COPY.placeholder}
        searchGlyph
      />

      {firstVisit ? (
        <PlaceEmptyState
          testID="search-empty"
          hue={EMPTY_STATE_HUE.search}
          glyph={(color) => <SearchGlyph color={color} />}
          title={SEARCH_COPY.emptyTitle}
          body={SEARCH_COPY.emptyBody}
        />
      ) : null}
      {jumpMode !== null ? (
        <ChannelJumpList
          quickLinks={firstVisit}
          letters={jumpMode === "letters" ? jumpLetters : ""}
          jump={jump}
          onOpen={(channel) => openJumpChannel(channel.id)}
          showMoreNote={chapterFeatures}
        />
      ) : null}

      {typed === "" ? (
        recent.length > 0 ? (
          <View testID="recent-searches">
            <View style={styles.headingRow}>
              <Text accessibilityRole="header" style={styles.heading}>
                {SEARCH_COPY.recent}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear recent searches"
                hitSlop={12}
                onPress={clearRecent}
              >
                <Text style={[styles.clear, { color: accent }]}>
                  {SEARCH_COPY.clearRecent}
                </Text>
              </Pressable>
            </View>
            {recent.map((words) => (
              <PressableRow
                key={words}
                accessibilityRole="button"
                accessibilityLabel={`Search for ${words}`}
                onPress={() => setQuery(words)}
                style={styles.row}
              >
                <Text style={styles.label} numberOfLines={1}>
                  {words}
                </Text>
              </PressableRow>
            ))}
          </View>
        ) : null
      ) : (
        <>
          {runnable ? (
            <FilterChips
              scroll
              chips={chips}
              selected={shownFilter}
              onSelect={(value) =>
                setFilter((value as FindFilter | null) ?? "All")
              }
              accessibilityLabel="Show results from"
            />
          ) : null}
          {status ? (
            <Text accessibilityLiveRegion="polite" style={styles.status}>
              {status}
            </Text>
          ) : null}
          {partial ? <Text style={styles.status}>{partial}</Text> : null}
          {browserFailed ? (
            <Text accessibilityLiveRegion="polite" style={styles.status}>
              {SETTINGS_SEARCH_COPY.browserFailed}
            </Text>
          ) : null}
          <View testID="search-results">
            {rows.map((row, index) => (
              <View key={row.id}>
                {rows[index - 1]?.group !== row.group ? (
                  <Text accessibilityRole="header" style={styles.heading}>
                    {row.group}
                  </Text>
                ) : null}
                <PressableRow
                  accessibilityRole="button"
                  accessibilityLabel={
                    row.hint ? `${row.label}, ${row.hint}` : row.label
                  }
                  accessibilityHint={
                    row.route ? "Opens it." : "Opens the web dashboard."
                  }
                  onPress={() => open(row)}
                  style={styles.row}
                >
                  <Text style={styles.label} numberOfLines={1}>
                    {row.group === "Channels" ? `#${row.label}` : row.label}
                  </Text>
                  {row.hint ? (
                    <Text style={styles.hint} numberOfLines={1}>
                      {row.route
                        ? row.hint
                        : `${row.hint}. ${SETTINGS_SEARCH_COPY.onWeb}`}
                    </Text>
                  ) : null}
                </PressableRow>
              </View>
            ))}
          </View>
          {hasAsk ? (
            <PressableRow
              testID="search-ask"
              accessibilityRole="button"
              accessibilityLabel={SEARCH_COPY.askAbout(typed)}
              accessibilityHint="Opens Frapp Intelligence with these words."
              onPress={() => {
                selectionHaptic();
                remember(typed);
                setAskDraft(typed);
              }}
              style={[
                styles.row,
                styles.askRow,
                { borderColor: tint(accent, 0.3) },
              ]}
            >
              <FrappCrest height={18} color={accent} />
              <Text style={[styles.label, { color: accent }]} numberOfLines={1}>
                {SEARCH_COPY.askAbout(typed)}
              </Text>
            </PressableRow>
          ) : null}
        </>
      )}

      {hasAsk && askDraft !== null ? (
        <AskSheet
          key={askDraft}
          ref={askRef}
          initialDraft={askDraft}
          onClosed={() => setAskDraft(null)}
        />
      ) : null}
    </>
  );
}
