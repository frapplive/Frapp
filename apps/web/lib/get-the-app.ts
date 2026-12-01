import { createDismissedSuggestion } from "@/lib/dismissed-suggestion";
import { OPENED_FROM_APP_KEY, OPENED_FROM_APP_VALUE } from "@repo/validation";

/**
 * Whether this browser dismissed the phone dashboard's Get the app card
 * (#4002). Per browser, like What's new's marker (`lib/whats-new.ts`): the card
 * is about this phone, so dismissing it on one phone says nothing about
 * another, and a member who installs the app stops using this browser anyway.
 */
export const GET_THE_APP_DISMISSED_STORAGE_KEY =
  "frapp.web.get-the-app-dismissed";

/**
 * Set for the tab's session when a page was opened by the app itself
 * (`?from=app`, the setup list's web-only steps): that is the app's in-app
 * browser, whose user agent is a phone's, and someone in it has the app.
 * Session-long because the mark is only on the first page they land on.
 */
const OPENED_FROM_APP_SESSION_KEY = "frapp.web.opened-from-app";

function openedFromApp(): boolean {
  try {
    if (
      new URLSearchParams(window.location.search).get(OPENED_FROM_APP_KEY) ===
      OPENED_FROM_APP_VALUE
    ) {
      window.sessionStorage.setItem(OPENED_FROM_APP_SESSION_KEY, "1");
      return true;
    }
    return window.sessionStorage.getItem(OPENED_FROM_APP_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

const suggestion = createDismissedSuggestion(
  GET_THE_APP_DISMISSED_STORAGE_KEY,
  openedFromApp,
);

export const dismissGetTheApp = suggestion.dismiss;
/** True on the server and through hydration, so the card never flashes in. */
export const useGetTheAppDismissed = suggestion.useDismissed;
/** Test seam: a fresh page load. */
export const resetGetTheAppForTests = suggestion.resetForTests;
