import { matchWords } from "@repo/hooks/lit-words";
import { useEffect, useMemo, useState, type ComponentProps } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, View } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import {
  SETTINGS_CLUSTER_NAMES,
  SETTINGS_SEARCH_COPY,
  SETTINGS_WINDOW_WORDS,
  chapterSettingsPages,
  isSettingsPageBuilt,
  searchSettingsPages,
  settingPhoneTarget,
  settingsMatchCount,
  settingsPageById,
  useCurrentChapter,
  useSettingsPages,
  useSettingsSearchReport,
  useWarmSettingsOnOpen,
  useWarmSettingsPages,
  type SettingEntry,
  type SettingsArea,
  type SettingsMatchGroup,
  type SettingsPage,
  type SettingsSearchOpened,
} from "@repo/hooks";
import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import { storedChapterAccent } from "@repo/hooks/settings-chapter-profile";
import { useShellLook } from "@repo/hooks/shell-look";
import { SHELL_PLACE_NAMES } from "@repo/validation";
import { openSetting } from "@/lib/settings/settings-search";
import { useIsCouncil } from "@repo/hooks/tenant-kind";
import { useLatestTrack } from "@/lib/use-latest-track";
import { RowsBars } from "../shell/loading-screen";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { ChapterMark } from "@repo/ui/phone/chapter-mark";
import { paper } from "@repo/theme/paper";
import { space } from "@repo/theme/phone";
import { AtInset } from "@repo/ui/phone/edge";
import { Header } from "../ui/header";
import { SmallPlate } from "@repo/ui/phone/plate";
import { Group } from "@repo/ui/phone/group";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonTicket } from "@repo/ui/phone/skeleton";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast } from "@repo/ui/phone/toast";
import { SettingsRow, phoneLinks, settingsLinkPress } from "./settings-rows";

/** What holds each area's pages, which Back from one names: your Profile, or Chapter settings. */
export const SETTINGS_LIST_TITLES: Readonly<Record<SettingsArea, string>> = {
  personal: OWN_PROFILE_WORDS.title,
  chapter: SHELL_PLACE_NAMES.chapterSettings,
};

/**
 * Opens a setting from the new tree: its page here once that page is built
 * (`isSettingsPageBuilt`, 3F2 #7444 onward), else where it lives today, lit
 * at it (`openSetting`). The lists' search and the
 * bar's Settings results all open a setting here.
 */
export function openNewSetting(
  router: ReturnType<typeof useRouter>,
  entry: SettingEntry,
  options: {
    chapterFeatures: boolean;
    /** The shell's push (`useShellNav`), whose latch holds a double tap to one screen. */
    open: (route: string) => void;
  },
): void {
  if (isSettingsPageBuilt(entry.home.page)) {
    // A feature page's setting opens on its tab; a list the page opens
    // lands on the list.
    options.open(
      settingsPageRoute(
        { id: entry.home.page },
        { tab: entry.home.tab, view: entry.home.view },
      ),
    );
    return;
  }
  openSetting(router, entry, {
    chapterFeatures: options.chapterFeatures,
    onBrowserFailed: () =>
      errorToast({ line: SETTINGS_SEARCH_COPY.browserFailed }),
  });
}

/**
 * A row that opens a setting where it lives: its new page, or today's, lit
 * at it. It leads with its page's symbol, so a search's settings read as
 * belonging to the pages above them.
 */
function SettingRow({
  entry,
  meta,
  lit,
  onOpened,
}: {
  entry: SettingEntry;
  meta?: string;
  /** The searched words, lit where they appear in its name. */
  lit?: readonly string[];
  /** Told as it opens: the lists report the search it ended. */
  onOpened?: () => void;
}) {
  const router = useRouter();
  const open = useShellNav();
  const chapterFeatures = !useIsCouncil();
  // A setting only the web dashboard changes says so, as today's search does.
  const here =
    isSettingsPageBuilt(entry.home.page) ||
    !!settingPhoneTarget(entry, { chapterFeatures });
  return (
    <SettingsRow
      symbol={settingsPageById(entry.home.page).symbol}
      title={entry.label}
      lit={lit}
      meta={here ? meta : SETTINGS_SEARCH_COPY.onWeb}
      onOpen={() => {
        onOpened?.();
        openNewSetting(router, entry, { chapterFeatures, open });
      }}
    />
  );
}

/**
 * Chapter settings (cutover 3F, #6456; R12Phones), from the Chapter tab: the
 * chapter's own card, which opens its profile, then the same pages in the same named clusters and words as web's window
 * (`apps/web/frapp/settings/settings-window.tsx`, #7573). A chair with one
 * page goes straight to it: no list of one. Your own settings are on your
 * Profile (`own-settings.tsx`).
 *
 * Search settings is in the bar, and lists its finds under Your settings
 * and Chapter settings in place of the pages, each with where it lives, as
 * web's does. Every row leads with its page's symbol.
 */
export function ChapterSettingsScreen() {
  const router = useRouter();
  const open = useShellNav();
  const { pages, context, list, ready, failed, retry, retrying } =
    useSettingsPages("phone");
  const [typed, setTyped] = useState("");
  const inArea = chapterSettingsPages(pages);
  // Drawn as this phone last had it until the live answers land (#9459), as
  // web's window draws its own. What a row opens waits for the check.
  const drawn = chapterSettingsPages(list.still);
  // The loading shape while there is nothing to draw yet, or one row: a list
  // of one is on its way to that row's page.
  const coming =
    failed === undefined &&
    (ready ? drawn.length === 0 && inArea.length > 0 : drawn.length < 2);
  // A chair's one area, once the list is known: their door goes there.
  // Keyed by the page's id, so it replaces this list once. Not over a page
  // they have opened from it, which is what a replace would take, nor out
  // from under their search.
  const inFront = useIsFocused();
  const onlyPageId =
    ready && inFront && !typed && inArea.length === 1 ? inArea[0]!.id : null;

  // Each page's reads start before the member gets there, as on web
  // (#7605): the list's first few as it opens, and a row's as a finger
  // lands on it.
  const warm = useWarmSettingsPages(context);
  useWarmSettingsOnOpen(warm, ready ? inArea.map((page) => page.id) : []);

  useEffect(() => {
    if (onlyPageId) {
      router.replace(settingsPageRoute({ id: onlyPageId }, { straight: true }));
    }
  }, [onlyPageId, router]);

  const found = useMemo(
    () =>
      typed
        ? searchSettingsPages(typed, list.context, {
            // They are rows of Your settings.
            links: phoneLinks(),
          })
        : null,
    [typed, list.context],
  );
  // No count line, but a screen reader still hears how many it found, as
  // the line it replaced said (and only when the number changes).
  const count = found ? settingsMatchCount(found) : null;
  useEffect(() => {
    if (count !== null) {
      AccessibilityInfo.announceForAccessibility(
        count === 0
          ? SETTINGS_WINDOW_WORDS.none
          : SETTINGS_WINDOW_WORDS.results(count),
      );
    }
  }, [count]);
  const reportSearch = useSettingsSearchReport({
    typed,
    found,
    surface: "list",
    send: useLatestTrack(),
  });
  // The chapter itself is a card over the rows, not one of them.
  const profile = drawn.find((page) => page.id === "chapter-profile");
  const listed = drawn.filter((page) => page !== profile);
  const clusters = listed.reduce<SettingsPage[][]>((out, page, index) => {
    if (index === 0 || page.cluster !== listed[index - 1]!.cluster) {
      out.push([]);
    }
    out[out.length - 1]!.push(page);
    return out;
  }, []);

  return (
    <Screen
      bar={{
        search: {
          value: typed,
          onChange: setTyped,
          placeholder: SETTINGS_WINDOW_WORDS.search,
        },
      }}
      header={
        <Header title={SHELL_PLACE_NAMES.chapterSettings} picture="keys" />
      }
    >
      <View style={styles.groups}>
        {found ? (
          <SearchResults
            found={found}
            lit={matchWords(typed)}
            onOpened={reportSearch}
            onPage={(page) => open(settingsPageRoute(page))}
            go={open}
          />
        ) : failed !== undefined && drawn.length === 0 ? (
          // The Chapter pages come from the permissions read; when it failed
          // the list says so instead of drawing no rows (#7838). The kept
          // list stays while the check is asked again.
          <ErrorCard error={failed} onRetry={retry} retrying={retrying} />
        ) : coming ? (
          <RowsBars title={SHELL_PLACE_NAMES.chapterSettings} />
        ) : drawn.length === 0 ? (
          // The live answer took the last page they had here.
          <EmptyLine line={SETTINGS_WINDOW_WORDS.notYours} />
        ) : (
          <>
            {profile ? (
              <ProfileCard
                title={profile.title}
                symbol={profile.symbol}
                onPressIn={() => warm([profile.id])}
                onOpen={() => open(settingsPageRoute(profile))}
              />
            ) : null}
            {clusters.map((cluster) => (
              <View key={cluster[0]!.id}>
                {/* Named, as web's list names them (#7573): but the first is
                  the chapter's own, under its card. */}
                {profile && cluster[0]!.cluster === profile.cluster ? null : (
                  <SectionHeader
                    title={SETTINGS_CLUSTER_NAMES[cluster[0]!.cluster]!}
                  />
                )}
                <Group>
                  {cluster.map((page) => (
                    <SettingsRow
                      key={page.id}
                      symbol={page.symbol}
                      title={page.title}
                      onPressIn={() => warm([page.id])}
                      onOpen={() => open(settingsPageRoute(page))}
                    />
                  ))}
                </Group>
              </View>
            ))}
          </>
        )}
      </View>
    </Screen>
  );
}

/**
 * The chapter in its own color, which opens Chapter profile. With the chapter
 * not read it is a row like the rest: its page says so, with Try again.
 */
function ProfileCard({
  title,
  symbol,
  onPressIn,
  onOpen,
}: {
  title: string;
  symbol: ComponentProps<typeof SettingsRow>["symbol"];
  onPressIn: () => void;
  onOpen: () => void;
}) {
  const { isError } = useCurrentChapter();
  // Its name and look as the shell has them: the kept ones until it is read.
  const { chapter } = useShellLook();
  const color = storedChapterAccent(chapter);
  if (!chapter) {
    return isError ? (
      <Group>
        <SettingsRow
          symbol={symbol}
          title={title}
          onPressIn={onPressIn}
          onOpen={onOpen}
        />
      </Group>
    ) : (
      <Skeleton label={title}>
        <SkeletonTicket plate />
      </Skeleton>
    );
  }
  return (
    <AtInset>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${chapter.name}`}
        onPressIn={onPressIn}
        onPress={onOpen}
      >
        <SmallPlate
          color={color}
          lead={
            <ChapterMark
              size="large"
              on={color}
              name={chapter.name}
              logoUrl={chapter.logo_url}
              branding={chapter.branding}
            />
          }
          name={chapter.name}
          line={chapter.university}
          end={<Symbol name="open" size="small" tint={paper.inkLight} />}
        />
      </Pressable>
    </AtInset>
  );
}

/**
 * Search settings, typed: under Your settings and Chapter settings, the
 * group with the best find first, the pages it names, then the settings,
 * each with where it lives (R12Search), the typed words lit. No count line:
 * the list itself says how many.
 */
function SearchResults({
  found,
  lit,
  onOpened,
  onPage,
  go,
}: {
  found: SettingsMatchGroup[];
  lit: readonly string[];
  onOpened: (opened: SettingsSearchOpened) => void;
  onPage: (page: SettingsPage) => void;
  /** The shell's push (`useShellNav`). */
  go: (path: string) => void;
}) {
  if (found.length === 0) {
    return <EmptyLine line={SETTINGS_WINDOW_WORDS.none} />;
  }
  return (
    <>
      {found.map(({ area, pages, matches, links }) => (
        <View key={area}>
          <SectionHeader title={SETTINGS_WINDOW_WORDS.groups[area]} />
          <Group>
            {pages.map((page) => (
              <SettingsRow
                key={page.id}
                symbol={page.symbol}
                title={page.title}
                lit={lit}
                onOpen={() => {
                  onOpened({ kind: "page", id: page.id });
                  onPage(page);
                }}
              />
            ))}
            {matches.map((match) => (
              <SettingRow
                key={match.entry.id}
                entry={match.entry}
                meta={match.hint}
                lit={lit}
                onOpened={() =>
                  onOpened({ kind: "setting", id: match.entry.id })
                }
              />
            ))}
            {links.map((link) => {
              const press = settingsLinkPress(link, go);
              return (
                <SettingsRow
                  key={link.id}
                  symbol={link.symbol}
                  title={link.title}
                  lit={lit}
                  {...press}
                  onOpen={() => {
                    onOpened({ kind: "link", id: link.id });
                    press.onOpen?.();
                  }}
                />
              );
            })}
          </Group>
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
});
