import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  SETTINGS_SEARCH_COPY,
  SETTINGS_WINDOW_WORDS,
  chapterSettingsPages,
  searchSettingsPages,
  settingHomeHint,
  settingPhoneTarget,
  useSettingsPages,
  type SettingEntry,
  type SettingsArea,
  type SettingsPage,
} from "@repo/hooks";
import { SHELL_PLACE_NAMES, SHELL_WORDS } from "@repo/validation";
import { LEGAL_LINKS } from "@/lib/more/legal";
import { openSetting } from "@/lib/settings/settings-search";
import { useIsCouncil } from "@/lib/tenant-kind";
import { SHELL_PATHS, settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space, text } from "../theme";
import { SearchField } from "../ui/field";
import { Header } from "../ui/header";
import { MenuSheet } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";

/** Each list's title: Profile › Settings, the chapter's page › Chapter settings. */
export const SETTINGS_LIST_TITLES: Readonly<Record<SettingsArea, string>> = {
  personal: SHELL_WORDS.settings,
  chapter: SHELL_PLACE_NAMES.chapterSettings,
};

const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

/** A row that opens a setting where it lives today, lit at it. */
export function SettingRow({
  entry,
  meta,
}: {
  entry: SettingEntry;
  meta?: string;
}) {
  const router = useRouter();
  const chapterFeatures = !useIsCouncil();
  // A setting only the web dashboard changes says so, as today's search does.
  const here = !!settingPhoneTarget(entry, { chapterFeatures });
  return (
    <Row
      size={meta || !here ? "base" : "compact"}
      title={entry.label}
      meta={here ? meta : SETTINGS_SEARCH_COPY.onWeb}
      trailing={opens}
      onOpen={() =>
        openSetting(router, entry, {
          chapterFeatures,
          onBrowserFailed: () =>
            toast({ line: SETTINGS_SEARCH_COPY.browserFailed }),
        })
      }
    />
  );
}

/**
 * Settings on the phone (cutover 3F, #6456; R12Phones): two lists, the same
 * pages in the same order and words as web's window (`settings-window.tsx`
 * in `apps/web/frapp/settings`). Profile › Settings holds User's pages, then
 * What's new and Terms and privacy; the chapter's page › Chapter settings
 * holds Chapter's, in the same clusters web draws with thin breaks. A chair
 * whose Chapter group is one page goes straight to it: no list of one.
 *
 * Search settings sits over the list and lists its matches under User and
 * Chapter in place of the pages, each with where it lives, as web's does.
 */
export function SettingsListScreen({ area }: { area: SettingsArea }) {
  const router = useRouter();
  const open = useShellNav();
  const { pages, context } = useSettingsPages();
  const [typed, setTyped] = useState("");
  const [legal, setLegal] = useState(false);
  const inArea =
    area === "chapter"
      ? chapterSettingsPages(pages)
      : pages.filter((page) => page.area === "personal");
  const known = context.permissions !== undefined;
  const straightTo = area === "chapter" && known && inArea.length === 1;

  useEffect(() => {
    if (straightTo) router.replace(settingsPageRoute(inArea[0]!));
  }, [straightTo, router, inArea]);

  const found = useMemo(
    () => (typed ? searchSettingsPages(typed, context) : null),
    [typed, context],
  );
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
          field={
            <SearchField
              onWash
              value={typed}
              onChange={setTyped}
              placeholder={SETTINGS_WINDOW_WORDS.search}
            />
          }
        />
      }
    >
      <View style={styles.groups}>
        {found ? (
          <SearchResults found={found} />
        ) : (
          clusters.map((cluster) => (
            <Group key={cluster[0]!.id}>
              {cluster.map((page) => (
                <Row
                  key={page.id}
                  size="compact"
                  title={page.title}
                  trailing={opens}
                  onOpen={() => open(settingsPageRoute(page))}
                />
              ))}
            </Group>
          ))
        )}
        {!found && area === "personal" ? (
          <Group>
            <Row
              size="compact"
              title={SHELL_WORDS.whatsNew}
              trailing={opens}
              onOpen={() => open(SHELL_PATHS.whatsNew)}
            />
            <Row
              size="compact"
              title={SETTINGS_WINDOW_WORDS.legal}
              trailing={opens}
              onOpen={() => setLegal(true)}
            />
          </Group>
        ) : null}
      </View>
      <MenuSheet
        open={legal}
        onClose={() => setLegal(false)}
        title={SETTINGS_WINDOW_WORDS.legal}
        label={SETTINGS_WINDOW_WORDS.legal}
        entries={LEGAL_LINKS.map((link) => ({
          label: link.label,
          icon: "link" as const,
          opens: true,
          onSelect: () => {
            WebBrowser.openBrowserAsync(link.url).catch(() =>
              toast({ line: SETTINGS_SEARCH_COPY.browserFailed }),
            );
          },
        }))}
      />
    </Screen>
  );
}

/** Search settings, typed: the matches under User and Chapter (R12Search). */
function SearchResults({
  found,
}: {
  found: ReturnType<typeof searchSettingsPages>;
}) {
  const groups = (["personal", "chapter"] as const)
    .map((area) => ({ area, matches: found[area] }))
    .filter((group) => group.matches.length > 0);
  if (groups.length === 0)
    return <EmptyLine line={SETTINGS_WINDOW_WORDS.none} />;
  const count = groups.reduce((sum, group) => sum + group.matches.length, 0);
  return (
    <>
      <Text accessibilityLiveRegion="polite" style={styles.count}>
        {SETTINGS_WINDOW_WORDS.results(count)}
      </Text>
      {groups.map(({ area, matches }) => (
        <View key={area}>
          <SectionHeader title={SETTINGS_WINDOW_WORDS.groups[area]} />
          <Group>
            {matches.map((match) => (
              <SettingRow
                key={match.entry.id}
                entry={match.entry}
                meta={settingHomeHint(match.entry)}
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
  count: { ...text("label"), color: color.textMuted },
});
