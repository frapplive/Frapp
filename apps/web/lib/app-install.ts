import { type NativeApp, type NativePlatform } from "@repo/validation";
import { useNativeApp } from "@/lib/use-phone-platform";

/**
 * Where a phone gets this environment's app (2026-11-19): the one link every
 * "Get the app" button on the web follows, on the invite hand-off, the phone
 * dashboard's Get the app card and the check-in page.
 *
 * During the beta the apps aren't on the stores' public listings. The iPhone
 * app comes from a TestFlight external group's public link, which anyone can
 * open without being added by Apple ID, and the Android app from Play's tester
 * page. Each app's links live with the app (`installUrls` in
 * `@repo/validation`'s `native-app.ts`, 2026-12-01), the same default the
 * API's update screen reads, so neither depends on a setting someone has to
 * remember. `NEXT_PUBLIC_IOS_INSTALL_URL` / `NEXT_PUBLIC_ANDROID_INSTALL_URL`
 * still override them (public, inlined at build, so a changed value reaches
 * the page at the next web deploy).
 *
 * A platform with no link (Frapp Staging on Android until its tester link is
 * recorded, #6487) offers no install button.
 */
export function appInstallUrl(
  platform: NativePlatform,
  app: NativeApp,
  configured: Readonly<Record<NativePlatform, string | undefined>>,
): string | null {
  return (
    validInstallUrl(configured[platform]) ??
    validInstallUrl(app.installUrls[platform] ?? undefined)
  );
}

/**
 * An https URL, or null: a malformed value draws no button rather than a dead
 * one. The same test as the API's `isHttpsUrl` (`client-policy.service.ts`),
 * since both fall back to the same `installUrls`.
 */
function validInstallUrl(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value || !/^https:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Where an install link leads, so the button can say what happens next. */
export type InstallSource = "testflight" | "play-testing" | "store";

export function installSource(url: string): InstallSource {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "store";
  }
  if (parsed.host === "testflight.apple.com") return "testflight";
  if (
    parsed.host === "play.google.com" &&
    /^\/apps\/(internaltest|testing)\b/.test(parsed.pathname)
  ) {
    return "play-testing";
  }
  return "store";
}

/**
 * The configured links. Each `process.env.NEXT_PUBLIC_*` is written out in
 * full so Next inlines it into the client bundle.
 */
function configuredInstallUrls(): Record<NativePlatform, string | undefined> {
  return {
    ios: process.env.NEXT_PUBLIC_IOS_INSTALL_URL,
    android: process.env.NEXT_PUBLIC_ANDROID_INSTALL_URL,
  };
}

/**
 * This dashboard's app and the link that installs it on `platform` (none off
 * a phone).
 */
export function useAppInstall(platform: NativePlatform | null): {
  app: NativeApp;
  installUrl: string | null;
} {
  const app = useNativeApp();
  return {
    app,
    installUrl:
      platform === null
        ? null
        : appInstallUrl(platform, app, configuredInstallUrls()),
  };
}
