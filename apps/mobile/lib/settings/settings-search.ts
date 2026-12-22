import * as WebBrowser from "expo-web-browser";
import {
  settingPhoneTarget,
  settingWebPath,
  type SettingEntry,
  type SettingPhoneScreen,
} from "@repo/hooks";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import {
  openNotificationTarget,
  type NotificationTarget,
} from "@/lib/notifications/targets";

/**
 * Where a setting opens on the phone, or null for one only web changes there:
 * on a council (`chapterFeatures: false`), the Chapter tab's config parts.
 */
export function settingPhoneRoute(
  entry: SettingEntry,
  options: { chapterFeatures?: boolean } = {},
): NotificationTarget | null {
  const phone = settingPhoneTarget(entry, options);
  if (!phone) return null;
  const params: Record<string, string> = { ...phone.params };
  // A page pushed inside the screen (Settings' `?page=`, #6032) opens as its
  // own stack entry, so back returns to the screen's first page.
  if (phone.page) params.page = phone.page;
  if (phone.anchor) params.setting = entry.id;
  return Object.keys(params).length > 0
    ? { pathname: phone.screen, params }
    : { pathname: phone.screen };
}

/** The dashboard address for a setting the phone has no screen for. */
export function settingWebUrl(entry: SettingEntry): string | null {
  const path = settingWebPath(entry);
  return path ? `${webAppOrigin()}${path}` : null;
}

type Router = Parameters<typeof openNotificationTarget>[0];

/**
 * Opens a setting: lit in place when it is on the screen the member is on
 * (`here`), pushed with its `setting` param when it is on another, and on the
 * web dashboard, in the browser, when the phone has no screen for it.
 */
export function openSetting(
  router: Router,
  entry: SettingEntry,
  options: {
    here?: SettingPhoneScreen;
    jumpHere?: (settingId: string) => void;
    onBrowserFailed?: () => void;
    /** False on a council, whose Chapter tab parts open on the web. */
    chapterFeatures?: boolean;
  } = {},
): void {
  const route = settingPhoneRoute(entry, {
    chapterFeatures: options.chapterFeatures,
  });
  if (route) {
    // Only the first page carries a search field, so a match on one of its
    // pushed pages opens that page rather than lighting it in place.
    if (
      options.here === entry.phone?.screen &&
      !entry.phone?.page &&
      options.jumpHere
    ) {
      options.jumpHere(entry.id);
      return;
    }
    openNotificationTarget(router, route);
    return;
  }
  const url = settingWebUrl(entry);
  if (url) {
    WebBrowser.openBrowserAsync(url).catch(() => options.onBrowserFailed?.());
  }
}
