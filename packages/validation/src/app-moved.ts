import { PRODUCTION_API_ORIGIN, PRODUCTION_APP_ORIGIN } from "./invite-token";
import { NATIVE_APP_ID, STORE_LISTING_URLS } from "./native-app";

/**
 * The notice a staging whose chapter moved to production shows (#7334), in
 * the same words on Frapp Staging (`client-policy-gate.tsx`) and the staging
 * web and desktop (`apps/web/frapp/root/app-moved.tsx`). The API says when:
 * `moved` on `GET /v1/client-policy`, set by one staging switch
 * (`docs/ops/database/chapter-move.md` § Locking staging). Each app draws it
 * full screen with no way past it, because a member who kept using the old
 * app would be posting into a copy nobody reads.
 */
export const APP_MOVED_WORDS = {
  title: "Your chapter has moved",
  line: "It's on the real Frapp app now, and your chats, events, files and points came with it. Get the app and sign in with the same account you use here.",
  /** The web's main link, to the same page on the production dashboard. */
  openWeb: "Open Frapp",
  /** Beside the name of the device the notice is open on. */
  thisDevice: "This device",
  linkFailed: "Couldn't open the link. Search for Frapp in your app store.",
} as const;

/**
 * The Google Group Play's closed test admits testers through, and the page
 * where a member of it opts in (`docs/ops/deployment/mobile.md` § Android:
 * the closed test). The opt-in page is Play's fixed address for the app; it
 * refuses an account that isn't in the group yet, so the group comes first.
 * Until Play lists Frapp publicly, an Android phone can only install it this
 * way.
 */
export const ANDROID_TEST_GROUP_URL = "https://groups.google.com/g/frapp-beta";
export const ANDROID_TEST_OPT_IN_URL = `https://play.google.com/apps/testing/${NATIVE_APP_ID}`;

/** A device the moved notice explains getting Frapp on. */
export type AppMovedDeviceKey = "ios" | "android" | "windows" | "mac" | "web";

export interface AppMovedStep {
  text: string;
  /** The link that does the step, as a small button under it. */
  action?: { label: string; href: string };
}

export interface AppMovedDevice {
  key: AppMovedDeviceKey;
  name: string;
  /** One line before the steps, where the steps need a reason. */
  hint?: string;
  steps: readonly AppMovedStep[];
}

/**
 * How to get the real app on each device, in the order the notice lists
 * them. The notice opens the one it is shown on. The web and desktop leave
 * out the Web row, since their own main button opens the same page on
 * production; the phone lists every row.
 */
export const APP_MOVED_DEVICES: readonly AppMovedDevice[] = [
  {
    key: "ios",
    name: "iPhone",
    steps: [
      {
        text: "Get Frapp from the App Store.",
        action: { label: "App Store", href: STORE_LISTING_URLS.ios },
      },
      {
        text: "Sign in with the same email, Google or Apple account you used here.",
      },
      { text: "Delete Frapp Staging." },
    ],
  },
  {
    key: "android",
    name: "Android",
    hint: "Frapp is a Google Play test for now, so Play shows it after two quick steps.",
    steps: [
      {
        text: "Join the Frapp testers group with the Google account on your phone.",
        action: { label: "Join the group", href: ANDROID_TEST_GROUP_URL },
      },
      {
        text: "Open the tester link and tap Become a tester.",
        action: { label: "Become a tester", href: ANDROID_TEST_OPT_IN_URL },
      },
      {
        text: "Install Frapp from Google Play.",
        action: { label: "Google Play", href: STORE_LISTING_URLS.android },
      },
      {
        text: "Sign in with the same account you used here, then delete Frapp Staging.",
      },
    ],
  },
  {
    key: "windows",
    name: "Windows",
    steps: [
      {
        text: "Download Frapp for Windows.",
        action: {
          label: "Download",
          href: `${PRODUCTION_API_ORIGIN}/v1/desktop/downloads/windows`,
        },
      },
      { text: "Open the file to install it." },
      { text: "Sign in with the same account, then uninstall Frapp Staging." },
    ],
  },
  {
    key: "mac",
    name: "Mac",
    steps: [
      {
        text: "Download Frapp for Mac.",
        action: {
          label: "Download",
          href: `${PRODUCTION_API_ORIGIN}/v1/desktop/downloads/mac`,
        },
      },
      { text: "Open it and drag Frapp into Applications." },
      {
        text: "Sign in with the same account, then move Frapp Staging to the Trash.",
      },
    ],
  },
  {
    key: "web",
    name: "Web",
    steps: [
      {
        text: "Open Frapp in your browser at app.frapp.live. Links people sent you before still work there.",
        action: { label: APP_MOVED_WORDS.openWeb, href: PRODUCTION_APP_ORIGIN },
      },
    ],
  },
];
