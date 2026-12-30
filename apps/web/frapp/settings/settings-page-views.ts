"use client";

import {
  SETTINGS_PAGES,
  settingsPageBySlug,
  type SettingsPagesContext,
} from "@repo/hooks/settings-pages";
import type {
  SettingsArea,
  SettingsPageId,
  SettingsPageView,
} from "@repo/hooks/settings-search";
import { view, type View } from "../shell/page-code";
import { PageLoading } from "./page-loading";

/**
 * The pages built in the new look, by their id: each step of 3F adds its
 * own, with its id in `BUILT_SETTINGS_PAGES` (`@repo/hooks`), which the
 * window's spec holds this to. Each is its own piece of code (#9423), so the
 * window opens with the one page it shows and the rest come while the app is
 * idle.
 */
export const BUILT_PAGE_VIEWS: Partial<
  Record<
    SettingsPageId,
    View<{
      context: SettingsPagesContext;
      view?: SettingsPageView;
      /** The tier, role, group or member a view opens (`?item=`). */
      item?: string;
    }>
  >
> = {
  // 3F2 (#7444).
  notifications: view(
    () => import("./notifications-page").then((page) => page.NotificationsPage),
    PageLoading,
  ),
  chat: view(
    () => import("./chat-page").then((page) => page.ChatPage),
    PageLoading,
  ),
  // 3F3 (#7445).
  "linked-apps": view(
    () => import("./linked-apps-page").then((page) => page.LinkedAppsPage),
    PageLoading,
  ),
  intelligence: view(
    () => import("./intelligence-page").then((page) => page.IntelligencePage),
    PageLoading,
  ),
  account: view(
    () => import("./account-page").then((page) => page.AccountPage),
    PageLoading,
  ),
  // 3F10 (#7452): Appearance, moved into the window.
  appearance: view(
    () => import("./appearance").then((page) => page.AppearanceSettings),
    PageLoading,
  ),
  // Cutover 4.6 (#6564): Signed-in devices.
  devices: view(
    () => import("./devices-page").then((page) => page.DevicesPage),
    PageLoading,
  ),
  // 3F4 (#7446).
  "chapter-profile": view(
    () =>
      import("./chapter-profile-page").then((page) => page.ChapterProfilePage),
    PageLoading,
  ),
  semester: view(
    () => import("./semester-page").then((page) => page.SemesterPage),
    PageLoading,
  ),
  // 3F5 (#7447).
  roles: view(
    () => import("./roles-page").then((page) => page.RolesPage),
    PageLoading,
  ),
  // 3F6 (#7448).
  members: view(
    () => import("./members-page").then((page) => page.MembersPage),
    PageLoading,
  ),
  // 3F7 (#7449).
  "chapter-chat": view(
    () => import("./chapter-chat-page").then((page) => page.ChapterChatPage),
    PageLoading,
  ),
  // 3F8 (#7450).
  calendar: view(
    () => import("./calendar-page").then((page) => page.CalendarPage),
    PageLoading,
  ),
  meetings: view(
    () => import("./meetings-page").then((page) => page.MeetingsPage),
    PageLoading,
  ),
  resources: view(
    () => import("./resources-page").then((page) => page.ResourcesPage),
    PageLoading,
  ),
  // 3F9 (#7451).
  "points-and-hours": view(
    () => import("./points-page").then((page) => page.PointsPage),
    PageLoading,
  ),
  recruitment: view(
    () => import("./recruitment-page").then((page) => page.RecruitmentPage),
    PageLoading,
  ),
  "chapter-intelligence": view(
    () =>
      import("./chapter-intelligence-page").then(
        (page) => page.ChapterIntelligencePage,
      ),
    PageLoading,
  ),
  // 3F10 (#7452).
  billing: view(
    () => import("./billing-page").then((page) => page.BillingPage),
    PageLoading,
  ),
  logs: view(
    () => import("./logs-page").then((page) => page.LogsPage),
    PageLoading,
  ),
  reports: view(
    () => import("./reports-page").then((page) => page.ReportsPage),
    PageLoading,
  ),
};

/** Every page's code, in the list's order. */
export const ALL_SETTINGS_PAGES: readonly (() => Promise<unknown>)[] =
  SETTINGS_PAGES.flatMap(({ id }) => BUILT_PAGE_VIEWS[id]?.warm ?? []);

/**
 * Fetches the code of the page an address opens. A group's own address opens
 * the first page its viewer has, which only the window knows: here it is the
 * group's first, and the window asks for the right one as it opens.
 */
export function settingsPageCode(
  area: SettingsArea,
  slug: string | undefined,
): Promise<unknown> {
  const page = slug
    ? settingsPageBySlug(area, slug)
    : SETTINGS_PAGES.find((each) => each.area === area);
  return (page && BUILT_PAGE_VIEWS[page.id]?.warm()) ?? Promise.resolve();
}
