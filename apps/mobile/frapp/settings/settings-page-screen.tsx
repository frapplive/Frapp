import type { ComponentType } from "react";
import {
  SETTINGS_PAGES,
  SETTINGS_WINDOW_WORDS,
  settingsPageItem,
  settingsPageLocks,
  settingsPageView,
  type SettingsPageId,
  type SettingsPageView,
  useSettingsPages,
  useChatOnly,
} from "@repo/hooks";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { CHAT_ONLY_HOLD_WORD } from "@repo/validation";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { ReadOnlyRow } from "../shell/read-only-row";
import { LockedHere } from "@repo/ui/phone/locked";
import { Screen, ScreenNotice } from "../ui/screen";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { AccountScreen } from "./account-screen";
import { AppearanceScreen } from "./appearance-screen";
import { DevicesScreen } from "./devices-screen";
import { ChapterProfilePageScreen } from "./chapter-profile-screen";
import {
  ChannelsScreen,
  ChapterChatScreen,
  ReportQueueScreen,
} from "./chapter-chat-screen";
import { CalendarEventTypesScreen, CalendarScreen } from "./calendar-screen";
import { MeetingSectionsScreen, MeetingsScreen } from "./meetings-screen";
import {
  DriveScreen,
  ResourcesDocumentTypesScreen,
  ResourcesScreen,
} from "./resources-screen";
import { DriveAccessReviewScreen } from "./drive-access-review";
import { PointsScreen } from "./points-screen";
import { ClaudeScreen } from "./claude-screen";
import { GoalScreen } from "./goal-view";
import {
  PointsLedgerScreen,
  ServiceHistoryScreen,
  ServiceReviewScreen,
} from "./points-tools";
import { StudyHoursScreen } from "./study-hours";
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
import { SETTINGS_LIST_TITLES } from "./settings-list";

/**
 * One page of the phone's Settings (3F, #6456; R12Phones), the same page as
 * web's window draws beside its list (`apps/web/frapp/settings/settings-window.tsx`).
 */
export function SettingsPageScreen({
  id,
  straight = false,
  view,
  item,
  semester,
  tab,
  can,
  setting,
}: {
  id: string | undefined;
  /** Opened in its list's place (a chair's one area): back is the Chapter tab. */
  straight?: boolean;
  /** A list the page opens as its own screen. */
  view?: string;
  /** The tier, role, group or person that screen opens. */
  item?: string;
  /** The past semester a person's study hours are shown in. */
  semester?: string;
  /** A feature page's tab (3F7, #7449). */
  tab?: string;
  /** One permission on a feature page. */
  can?: string;
  /** The row the page opens scrolled to (#8526). */
  setting?: string;
}) {
  const { ready, failed, retry, retrying } = useSettingsPages("phone");
  const chatOnly = useChatOnly();
  const checked = useGateOpen();
  const page = SETTINGS_PAGES.find((candidate) => candidate.id === id);
  const Built = page ? BUILT_PAGE_SCREENS[page.id] : undefined;
  if (!Built || !page) return <NoPageScreen />;
  const opened = settingsPageView(view);
  // A Chapter page decides what the viewer has from their permissions, so
  // until they are read it holds its shape (a cold start on a link). A read
  // that failed says so with Try again instead (#7838): the error card holds
  // no content, so the launch gate and the move timer count it as shown.
  // Every page holds that shape, under its name, while the access check is out
  // (#9459): the list that opens it is drawn before then.
  if (!checked || (page.area === "chapter" && !ready)) {
    return (
      <Screen
        bar={{
          backTo:
            opened || straight ? undefined : SETTINGS_LIST_TITLES[page.area],
        }}

        header={<Header title={opened ? undefined : page.title} />}
      >
        {failed !== undefined ? (
          <ErrorCard error={failed} onRetry={retry} retrying={retrying} />
        ) : (
          <Skeleton label={page.title}>
            <Group>
              <SkeletonRow lead="none" size="compact" />
              <SkeletonRow lead="none" size="compact" />
              <SkeletonRow lead="none" size="compact" />
            </Group>
          </Skeleton>
        )}
      </Screen>
    );
  }
  const locked = chatOnly && settingsPageLocks(page.id, opened);
  return (
    <LockedHere value={locked ? CHAT_ONLY_HOLD_WORD : null}>
      <ScreenNotice value={locked ? <ReadOnlyRow /> : null}>
        <Built
          view={opened}
          item={settingsPageItem(item, view)}
          semester={semester}
          tab={tab}
          can={can}
          setting={setting}
          straight={straight}
        />
      </ScreenNotice>
    </LockedHere>
  );
}

/** What a built page is opened with. */
export type BuiltPageProps = {
  view?: SettingsPageView;
  item?: string;
  semester?: string;
  /** A feature page's tab (3F7, #7449). */
  tab?: string;
  /** One permission on a feature page. */
  can?: string;
  /** The row the page opens scrolled to. */
  setting?: string;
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
 * `BUILT_PAGE_VIEWS`.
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
  "linked-apps": ({ view }) =>
    view === "claude" ? <ClaudeScreen /> : <LinkedAppsScreen />,
  intelligence: IntelligenceScreen,
  account: AccountScreen,
  // 3F10 (#7452): Appearance, moved into your Settings.
  appearance: () => <AppearanceScreen />,
  // Cutover 4.6 (#6564): Signed-in devices.
  devices: () => <DevicesScreen />,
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
  "chapter-chat": ({ view, tab, can, straight, item }) =>
    view === "reports" ? (
      // One channel's reports, from its Details (#7899), or the chapter's.
      <ReportQueueScreen channelId={item} />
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
    ) : view === "drive-access" ? (
      <DriveAccessReviewScreen />
    ) : view === "document-types" ? (
      <ResourcesDocumentTypesScreen />
    ) : (
      <ResourcesScreen tab={tab} can={can} straight={straight} />
    ),
  // 3F9 (#7451): Points and hours, Recruitment, chapter Frapp Intelligence.
  "points-and-hours": ({ view, item, semester, tab, can, straight }) => {
    const metric = goalOfView(view);
    if (metric) return <GoalScreen metric={metric} />;
    if (view === "ledger") return <PointsLedgerScreen />;
    if (view === "service-history") return <ServiceHistoryScreen />;
    if (view === "service-review") return <ServiceReviewScreen />;
    if (view === "study-hours") {
      return <StudyHoursScreen item={item} semester={semester} />;
    }
    return <PointsScreen tab={tab} can={can} straight={straight} />;
  },
  recruitment: ({ view, item, can, setting, straight }) =>
    view === "interest-form" || view === "stages" || view === "tags" ? (
      <RecruitmentViewScreen view={view} item={item} />
    ) : (
      <RecruitmentScreen can={can} setting={setting} straight={straight} />
    ),
  "chapter-intelligence": ChapterIntelligenceScreen,
  // 3F10 (#7452): Plan and billing (read-only on the phone), Logs, Reports.
  billing: BillingScreen,
  logs: LogsScreen,
  reports: ReportsScreen,
};

/**
 * An address that names no page (an old link, a typo): the back and the
 * line every page says to someone with nothing on it. Every real page is
 * built since 3F10 (#7452); #7573 took out the list a page drew of its
 * settings before then.
 */
function NoPageScreen() {
  return (
    <Screen>
      <EmptyLine line={SETTINGS_WINDOW_WORDS.notYours} />
    </Screen>
  );
}
