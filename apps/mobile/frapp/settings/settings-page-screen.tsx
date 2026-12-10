import type { ComponentType } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  SETTINGS_PAGES,
  SETTINGS_WINDOW_WORDS,
  settingsPageSections,
  settingsPageView,
  type SettingsPageId,
  type SettingsPageView,
  useSettingsPages,
} from "@repo/hooks";
import { color, space, text } from "../theme";
import { Header } from "../ui/header";
import { Group } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import {
  ChannelsScreen,
  ChapterChatScreen,
  ReportQueueScreen,
} from "./chapter-chat-screen";
import { CalendarEventTypesScreen, CalendarScreen } from "./calendar-screen";
import { MeetingSectionsScreen, MeetingsScreen } from "./meetings-screen";
import { DriveScreen, ResourcesScreen } from "./resources-screen";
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
  tab,
  can,
}: {
  id: string | undefined;
  /** Opened in its list's place (a chair's one area): back is the chapter's page. */
  straight?: boolean;
  /** A list the page opens as its own screen. */
  view?: string;
  /** A feature page's tab (3F7, #7449). */
  tab?: string;
  /** One permission's Who can on a feature page. */
  can?: string;
}) {
  const Built = id ? BUILT_PAGE_SCREENS[id as SettingsPageId] : undefined;
  if (Built) {
    return (
      <Built
        view={settingsPageView(view)}
        tab={tab}
        can={can}
        straight={straight}
      />
    );
  }
  return <PendingPageScreen id={id} straight={straight} />;
}

/**
 * The pages built in the new look, by their id, each with the lists it
 * opens as screens of their own: one per id in `BUILT_SETTINGS_PAGES`
 * (`@repo/hooks`), which the spec holds this to, as web's window holds
 * `BUILT_PAGE_VIEWS`. Every other page is a `PendingPageScreen`.
 */
export type BuiltPageProps = {
  view?: SettingsPageView;
  tab?: string;
  can?: string;
  straight?: boolean;
};

export const BUILT_PAGE_SCREENS: Partial<
  Record<SettingsPageId, ComponentType<BuiltPageProps>>
> = {
  // 3F2 (#7444).
  notifications: ({ view }) =>
    view === "conversations" ? (
      <ConversationsYouChangedScreen />
    ) : (
      <NotificationsScreen />
    ),
  chat: ({ view }) =>
    view === "blocked" ? <BlockedMembersScreen /> : <ChatScreen />,
  // 3F7 (#7449): the feature pages' frame, and Chapter › Chat.
  "chapter-chat": ({ view, tab, can, straight }) =>
    view === "reports" ? (
      <ReportQueueScreen />
    ) : view === "channels" ? (
      <ChannelsScreen />
    ) : (
      <ChapterChatScreen tab={tab} can={can} straight={straight} />
    ),
  // 3F8 (#7450): Calendar, Meetings and Resources.
  calendar: ({ view, tab, can, straight }) =>
    view === "event-types" ? (
      <CalendarEventTypesScreen />
    ) : (
      <CalendarScreen tab={tab} can={can} straight={straight} />
    ),
  meetings: ({ view, can, straight }) =>
    view === "sections" ? (
      <MeetingSectionsScreen />
    ) : (
      <MeetingsScreen can={can} straight={straight} />
    ),
  resources: ({ view, tab, can, straight }) =>
    view === "drive" ? (
      <DriveScreen />
    ) : (
      <ResourcesScreen tab={tab} can={can} straight={straight} />
    ),
};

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
