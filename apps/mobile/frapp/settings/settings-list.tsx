import { useEffect, useMemo, useState } from "react";
import {
  AccessibilityInfo,
  Keyboard,
  Platform,
  StyleSheet,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  SETTINGS_CLUSTER_NAMES,
  SETTINGS_PHONE_LINKS,
  SETTINGS_SEARCH_COPY,
  SETTINGS_WINDOW_WORDS,
  chapterSettingsPages,
  isSettingsPageBuilt,
  searchSettingsPages,
  settingPhoneTarget,
  settingsMatchCount,
  settingsPageById,
  useSettingsPages,
  useSettingsSearchReport,
  useWarmSettingsOnOpen,
  useWarmSettingsPages,
  type SettingEntry,
  type SettingsArea,
  type SettingsLink,
  type SettingsMatchGroup,
  type SettingsPage,
  type SettingsSearchOpened,
} from "@repo/hooks";
import {
  CONTROL_WORDS,
  SHELL_PLACE_NAMES,
  SHELL_WORDS,
} from "@repo/validation";
import { LEGAL_LINKS } from "@/lib/more/legal";
import { openSetting } from "@/lib/settings/settings-search";
import { useIsCouncil } from "@/lib/tenant-kind";
import { useLatestTrack } from "@/lib/use-latest-track";
import { SHELL_PATHS, settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space } from "../theme";
import { Button } from "../ui/button";
import { SearchField } from "../ui/field";
import { Header } from "../ui/header";
import { matchWords } from "../ui/lit";
import { MenuSheet } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Symbol, type SymbolName } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import { VersionLine } from "./version-line";

/** Each list's title: Profile › Settings, the chapter's page › Chapter settings. */
export const SETTINGS_LIST_TITLES: Readonly<Record<SettingsArea, string>> = {
  personal: SHELL_WORDS.settings,
  chapter: SHELL_PLACE_NAMES.chapterSettings,
};

const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

/**
 * Opens a setting from the new tree: its page here once that page is built
 * (`isSettingsPageBuilt`, 3F2 #7444 onward), else where it lives today, lit
 * at it (`openSetting`). The lists' search and the
 * Search screen's Settings group all open a setting here.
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

/** A page's symbol, leading its row on the lists and in search. */
function PageMark({ name }: { name: SymbolName }) {
  return <Symbol name={name} tint={color.textMuted} />;
}

/**
 * A row that opens a setting where it lives: its new page, or today's, lit
 * at it. It leads with its page's symbol, so a search's settings read as
 * belonging to the pages above them.
 */
export function SettingRow({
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
    <Row
      size={meta || !here ? "base" : "compact"}
      lead={<PageMark name={settingsPageById(entry.home.page).symbol} />}
      title={entry.label}
      lit={lit}
      meta={here ? meta : SETTINGS_SEARCH_COPY.onWeb}
      trailing={opens}
      onOpen={() => {
        onOpened?.();
        openNewSetting(router, entry, { chapterFeatures, open });
      }}
    />
  );
}

/**
 * Search settings over a list: the field, and on an iPhone Cancel beside it
 * while it is in use, which empties it and puts the keyboard away, as every
 * iPhone search field has (Paul, 2026-12-19, retiring the "no Cancel"
 * rule). Android's search has none: Back and the field's own clear do it.
 */
function SettingsSearchBar({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.searchBar}>
      <View style={styles.searchField}>
        <SearchField
          onWash
          value={value}
          onChange={onChange}
          onFocusChange={setFocused}
          placeholder={SETTINGS_WINDOW_WORDS.search}
        />
      </View>
      {Platform.OS === "ios" && (focused || value !== "") ? (
        <Button
          size="base"
          variant="plain"
          label={CONTROL_WORDS.cancel}
          onPress={() => {
            onChange("");
            Keyboard.dismiss();
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * Settings on the phone (cutover 3F, #6456; R12Phones): two lists, the same
 * pages in the same order and words as web's window (`settings-window.tsx`
 * in `apps/web/frapp/settings`). Profile › Settings holds User's pages, then
 * What's new and Terms and privacy; the chapter's page › Chapter settings
 * holds Chapter's, in the same named clusters web draws (#7573). A chair
 * whose Chapter group is one page goes straight to it: no list of one.
 *
 * The title stays; Search settings sits under it (2026-12-19: the field
 * had taken the title's place) and lists its finds under Your settings and
 * Chapter settings in place of the pages, each with where it lives, as
 * web's does. Every row leads with its page's symbol.
 */
export function SettingsListScreen({ area }: { area: SettingsArea }) {
  const router = useRouter();
  const open = useShellNav();
  const { pages, context, ready, failed, retry, retrying } =
    useSettingsPages("phone");
  const [typed, setTyped] = useState("");
  const [legal, setLegal] = useState(false);
  const inArea =
    area === "chapter"
      ? chapterSettingsPages(pages)
      : pages.filter((page) => page.area === "personal");
  // A chair's one area, once the list is known: their door goes there.
  // Keyed by the page's id, so it replaces this list once.
  const onlyPageId =
    area === "chapter" && ready && inArea.length === 1 ? inArea[0]!.id : null;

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
        ? searchSettingsPages(typed, context, {
            // What's new and Terms and privacy are rows of Your settings.
            links: SETTINGS_PHONE_LINKS,
          })
        : null,
    [typed, context],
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
  const openLink = (link: SettingsLink) => {
    if (link.id === "whats-new") open(SHELL_PATHS.whatsNew);
    else setLegal(true);
  };
  const clusters = inArea.reduce<SettingsPage[][]>((out, page, index) => {
    if (index === 0 || page.cluster !== inArea[index - 1]!.cluster) {
      out.push([]);
    }
    out[out.length - 1]!.push(page);
    return out;
  }, []);

  return (
    <Screen
      header={
        <Header
          lead="back"
          title={SETTINGS_LIST_TITLES[area]}
          searchBar={<SettingsSearchBar value={typed} onChange={setTyped} />}
        />
      }
    >
      <View style={styles.groups}>
        {found ? (
          <SearchResults
            found={found}
            lit={matchWords(typed)}
            onOpened={reportSearch}
            onPage={(page) => open(settingsPageRoute(page))}
            onLink={openLink}
          />
        ) : area === "chapter" && failed !== undefined ? (
          // The Chapter pages come from the permissions read; when it failed
          // the list says so instead of drawing no rows (#7838).
          <ErrorCard error={failed} onRetry={retry} retrying={retrying} />
        ) : (
          clusters.map((cluster) => (
            <View key={cluster[0]!.id}>
              {/* Named, as web's list names them (#7573). */}
              {area === "chapter" ? (
                <SectionHeader
                  title={SETTINGS_CLUSTER_NAMES[cluster[0]!.cluster]!}
                />
              ) : null}
              <Group>
                {cluster.map((page) => (
                  <Row
                    key={page.id}
                    size="compact"
                    lead={<PageMark name={page.symbol} />}
                    title={page.title}
                    trailing={opens}
                    onPressIn={() => warm([page.id])}
                    onOpen={() => open(settingsPageRoute(page))}
                  />
                ))}
              </Group>
            </View>
          ))
        )}
        {!found && area === "personal" ? (
          <>
            <Group>
              {SETTINGS_PHONE_LINKS.map((link) => (
                <Row
                  key={link.id}
                  size="compact"
                  lead={<PageMark name={link.symbol} />}
                  title={link.title}
                  trailing={opens}
                  onOpen={() => openLink(link)}
                />
              ))}
            </Group>
            <VersionLine />
          </>
        ) : null}
      </View>
      <MenuSheet
        open={legal}
        onClose={() => setLegal(false)}
        title={SETTINGS_WINDOW_WORDS.legal}
        label={SETTINGS_WINDOW_WORDS.legal}
        entries={LEGAL_LINKS.map((link) => ({
          label: link.label,
          track: "settings-list: link label",
          icon: "link" as const,
          opens: true,
          onSelect: () => {
            WebBrowser.openBrowserAsync(link.url).catch(() =>
              errorToast({ line: SETTINGS_SEARCH_COPY.browserFailed }),
            );
          },
        }))}
      />
    </Screen>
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
  onLink,
}: {
  found: SettingsMatchGroup[];
  lit: readonly string[];
  onOpened: (opened: SettingsSearchOpened) => void;
  onPage: (page: SettingsPage) => void;
  onLink: (link: SettingsLink) => void;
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
              <Row
                key={page.id}
                size="compact"
                lead={<PageMark name={page.symbol} />}
                title={page.title}
                lit={lit}
                trailing={opens}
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
            {links.map((link) => (
              <Row
                key={link.id}
                size="compact"
                lead={<PageMark name={link.symbol} />}
                title={link.title}
                lit={lit}
                trailing={opens}
                onOpen={() => {
                  onOpened({ kind: "link", id: link.id });
                  onLink(link);
                }}
              />
            ))}
          </Group>
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  searchBar: { flexDirection: "row", alignItems: "center", gap: space[2] },
  searchField: { flex: 1 },
});
