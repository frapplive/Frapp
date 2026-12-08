import { StyleSheet, Text, View } from "react-native";
import {
  SETTINGS_PAGES,
  SETTINGS_WINDOW_WORDS,
  settingsPageSections,
  useSettingsPages,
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
export function SettingsPageScreen({
  id,
  straight = false,
}: {
  id: string | undefined;
  /** Opened in its list's place (a chair's one area): back is the chapter's page. */
  straight?: boolean;
}) {
  const { context, ready } = useSettingsPages("phone");
  const page = SETTINGS_PAGES.find((candidate) => candidate.id === id);
  const sections = page && ready ? settingsPageSections(page, context) : [];
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={
            page && !straight ? SETTINGS_LIST_TITLES[page.area] : undefined
          }
          title={page?.title}
        />
      }
    >
      {!ready ? null : sections.length === 0 ? (
        <EmptyLine line={SETTINGS_WINDOW_WORDS.notYours} />
      ) : (
        <View style={styles.groups}>
          <Text style={styles.line}>{SETTINGS_WINDOW_WORDS.pending}</Text>
          {sections.map((section) => (
            <View key={section.tab ?? "page"}>
              {section.title ? <SectionHeader title={section.title} /> : null}
              <Group>
                {section.entries.map((entry) => (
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
