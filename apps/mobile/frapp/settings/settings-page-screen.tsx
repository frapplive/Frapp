import { StyleSheet, Text, View } from "react-native";
import {
  SETTINGS_PAGES,
  SETTINGS_WINDOW_WORDS,
  settingsOnPage,
  useSettingsPages,
  type SettingsPage,
} from "@repo/hooks";
import { color, space, text } from "../theme";
import { Header } from "../ui/header";
import { Group } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import { SETTINGS_LIST_TITLES, SettingRow } from "./settings-list";

/**
 * One page of the phone's Settings (3F, #6456; R12Phones), the same page as
 * web's window draws beside its list (`PendingPage` in
 * `apps/web/frapp/settings/settings-window.tsx`). Until a page's new look
 * is built, it lists its settings under its tabs, each opening where it
 * lives today, lit at it; each step of 3F swaps its pages in.
 */
export function SettingsPageScreen({ id }: { id: string | undefined }) {
  const { context } = useSettingsPages();
  const page: SettingsPage | undefined = SETTINGS_PAGES.find(
    (candidate) => candidate.id === id,
  );
  const entries = page ? settingsOnPage(page.id, context) : [];
  const sections = (page?.tabs ?? [{ id: undefined, title: "" }])
    .map((tab) => ({
      tab,
      entries: entries.filter((entry) => entry.home.tab === tab.id),
    }))
    .filter((section) => section.entries.length > 0);
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={page ? SETTINGS_LIST_TITLES[page.area] : undefined}
          title={page?.title}
        />
      }
    >
      {sections.length === 0 ? (
        <EmptyLine line={SETTINGS_WINDOW_WORDS.notYours} />
      ) : (
        <View style={styles.groups}>
          <Text style={styles.line}>{SETTINGS_WINDOW_WORDS.pending}</Text>
          {sections.map(({ tab, entries: rows }) => (
            <View key={tab.id ?? "page"}>
              {tab.title ? <SectionHeader title={tab.title} /> : null}
              <Group>
                {rows.map((entry) => (
                  <SettingRow key={entry.id} entry={entry} />
                ))}
              </Group>
            </View>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  line: { ...text("label"), color: color.textMuted },
});
