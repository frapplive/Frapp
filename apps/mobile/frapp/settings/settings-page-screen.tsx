import type { ComponentType } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  SETTINGS_PAGES,
  SETTINGS_WINDOW_WORDS,
  settingsPageItem,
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
import { EmptyLine, Skeleton, SkeletonRow } from "../ui/states";
import { AccountScreen } from "./account-screen";
import { AppearanceScreen } from "./appearance-screen";
import { ChapterProfilePageScreen } from "./chapter-profile-screen";
import {
  ChannelsScreen,
  ChapterChatScreen,
  ReportQueueScreen,
} from "./chapter-chat-screen";
import { CalendarEventTypesScreen, CalendarScreen } from "./calendar-screen";
import { MeetingSectionsScreen, MeetingsScreen } from "./meetings-screen";
import { DriveScreen, ResourcesScreen } from "./resources-screen";
import { PointsScreen } from "./points-screen";
import { GoalScreen } from "./goal-view";
import {
  PointsLedgerScreen,
  ServiceHistoryScreen,
  StudyZonesScreen,
} from "./points-tools";
import { RecruitmentScreen, RecruitmentViewScreen } from "./recruitment-screen";
import { ChapterIntelligenceScreen } from "./chapter-intelligence-screen";
import { BillingScreen } from "./billing-screen";
import { LogsScreen } from "./logs-screen";
import { ReportsScreen } from "./reports-screen";
import { goalOfView } from "@repo/hooks/points-hours-settings";
import { BlockedMembersScreen, ChatScreen } from "./chat-screen";
import { IntelligenceScreen } from "./intelligence-screen";
import { LinkedAppsScreen } from "./linked-apps-screen";
import {
  ConversationsYouChangedScreen,
  NotificationsScreen,
} from "./notifications-screen";
import { MembersPageScreen } from "./members-screen";
import { RolesPageScreen } from "./roles-screen";
import { SemesterPageScreen } from "./semester-screen";
import { SETTINGS_LIST_TITLES, SettingRow } from "./settings-list";

/**
 * One page of the phone's Settings (3F, #6456; R12Phones), the same page as
 * web's window draws beside its list (`PendingPage` in
 * `apps/web/frapp/settings/settings-window.tsx`). Until a page's new look
 * is built, it lists its settings under its tabs, each opening where it
 * lives today, lit at it; each step of 3F swaps its pages in (3F2, #7444:
 * Notifications and Chat; 3F3, #7445: Linked apps, Frapp Intelligence and
 * Account).
 */
export function SettingsPageScreen({
  id,
  straight = false,
  view,
  item,
  tab,
  can,
}: {
  id: string | undefined;
  /** Opened in its list's place (a chair's one area): back is the chapter's page. */
  straight?: boolean;
  /** A list the page opens as its own screen. */
  view?: string;
  /** The tier, role or group that screen opens. */
  item?: string;
  /** A feature page's tab (3F7, #7449). */
  tab?: string;
  /** One permission's Who can on a feature page. */
  can?: string;
}) {
  const { ready } = useSettingsPages("phone");
  const page = SETTINGS_PAGES.find((candidate) => candidate.id === id);
  const Built = page ? BUILT_PAGE_SCREENS[page.id] : undefined;
  if (!Built || !page) return <PendingPageScreen id={id} straight={straight} />;
  const opened = settingsPageView(view);
  // A Chapter page decides what the viewer has from their permissions, so
  // until they are read it holds its shape (a cold start on a link).
  if (page.area === "chapter" && !ready) {
    return (
      <Screen
        header={
          <Header
            lead="back"
            backTo={
              opened || straight ? undefined : SETTINGS_LIST_TITLES[page.area]
            }
            title={opened ? undefined : page.title}
          />
        }
      >
        <Skeleton label={page.title}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      </Screen>
    );
  }
  return (
    <Built
      view={opened}
      item={settingsPageItem(item)}
      tab={tab}
      can={can}
      straight={straight}
    />
  );
}

/** What a built page is opened with. */
export type BuiltPageProps = {
  view?: SettingsPageView;
  item?: string;
  /** A feature page's tab (3F7, #7449). */
  tab?: string;
  /** One permission's Who can on a feature page. */
  can?: string;
  /**
   * Opened in its list's place (`settings-list.tsx` replaces the list with
   * it): its header's back names no list.
   */
  straight?: boolean;
};

/**
 * The pages built in the new look, by their id, each with the lists it
 * opens as screens of their own: one per id in `BUILT_SETTINGS_PAGES`
 * (`@repo/hooks`), which the spec holds this to, as web's window holds
 * `BUILT_PAGE_VIEWS`. Every other page is a `PendingPageScreen`.
 */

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
  // 3F3 (#7445).
  "linked-apps": LinkedAppsScreen,
  intelligence: IntelligenceScreen,
  account: AccountScreen,
  // 3F10 (#7452): Appearance, moved into your Settings.
  appearance: () => <AppearanceScreen />,
  // 3F4 (#7446).
  "chapter-profile": ({ view, straight }) => (
    <ChapterProfilePageScreen view={view} straight={straight} />
  ),
  semester: SemesterPageScreen,
  // 3F5 (#7447).
  roles: RolesPageScreen,
  // 3F6 (#7448).
  members: MembersPageScreen,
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
  // 3F9 (#7451): Points and hours, Recruitment, chapter Frapp Intelligence.
  "points-and-hours": ({ view, tab, can, straight }) => {
    const metric = goalOfView(view);
    if (metric) return <GoalScreen metric={metric} />;
    if (view === "ledger") return <PointsLedgerScreen />;
    if (view === "service-history") return <ServiceHistoryScreen />;
    if (view === "study-zones") return <StudyZonesScreen />;
    return <PointsScreen tab={tab} can={can} straight={straight} />;
  },
  recruitment: ({ view, item, can, straight }) =>
    view === "interest-form" || view === "stages" || view === "tags" ? (
      <RecruitmentViewScreen view={view} item={item} />
    ) : (
      <RecruitmentScreen can={can} straight={straight} />
    ),
  "chapter-intelligence": ChapterIntelligenceScreen,
  // 3F10 (#7452): Plan and billing (read-only on the phone), Logs, Reports.
  billing: BillingScreen,
  logs: LogsScreen,
  reports: ReportsScreen,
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
