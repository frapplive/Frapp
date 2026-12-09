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
import { BlockedMembersScreen, ChatScreen } from "./chat-screen";
import {
  ConversationsYouChangedScreen,
  NotificationsScreen,
} from "./notifications-screen";
import { SETTINGS_LIST_TITLES, SettingRow } from "./settings-list";

/**
 * One page of the phone's Settings (3F, #6456; R12Phones), the same page as
 * web's window draws beside its list (`PendingPage` in
 * `apps/web/frapp/settings/settings-window.tsx`). Until a page's new look
 * is built, it lists its settings under its tabs, each opening where it
 * lives today, lit at it; each step of 3F swaps its pages in (3F2, #7444:
 * Notifications and Chat).
 */
export function SettingsPageScreen({
  id,
  straight = false,
  view,
}: {
  id: string | undefined;
  /** Opened in its list's place (a chair's one area): back is the chapter's page. */
  straight?: boolean;
  /** A list the page opens as its own screen. */
  view?: string;
}) {
  // The pages built in the new look (`BUILT_SETTINGS_PAGES`), and the lists
  // they open as screens of their own.
  if (id === "notifications") {
    return view === "conversations" ? (
      <ConversationsYouChangedScreen />
    ) : (
      <NotificationsScreen />
    );
  }
  if (id === "chat") {
    return view === "blocked" ? <BlockedMembersScreen /> : <ChatScreen />;
  }
  return <PendingPageScreen id={id} straight={straight} />;
}

/**
 * A page whose new look isn't built yet: its settings under its tabs, each
 * opening where it lives today, lit at it.
 */
function PendingPageScreen({
  id,
  straight,
}: {
  id: string | undefined;
  straight: boolean;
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
