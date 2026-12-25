import { STORE_LISTING_URLS, type NativePlatform } from "@repo/validation";

/**
 * Where a phone gets the app (2026-11-19): the one link every "Get the app"
 * button on the web follows, on the invite hand-off, the phone dashboard's Get
 * the app card and the check-in page. Null off a phone.
 *
 * During the beta the apps aren't on the stores' public listings. The iPhone
 * app comes from a TestFlight external group's public link, which anyone can
 * open without being added by Apple ID, and the Android app from Play's tester
 * page. `NEXT_PUBLIC_IOS_INSTALL_URL` / `NEXT_PUBLIC_ANDROID_INSTALL_URL` hold
 * them (public, inlined at build, so a changed value reaches the page at the
 * next web deploy). Unset or malformed, the store listing.
 */
export function appInstallUrl(platform: NativePlatform): string;
export function appInstallUrl(platform: NativePlatform | null): string | null;
export function appInstallUrl(platform: NativePlatform | null): string | null {
  if (platform === null) return null;
  // Each name is written out in full so Next inlines it into the client bundle.
  const configured =
    platform === "ios"
      ? process.env.NEXT_PUBLIC_IOS_INSTALL_URL
      : process.env.NEXT_PUBLIC_ANDROID_INSTALL_URL;
  return validInstallUrl(configured) ?? STORE_LISTING_URLS[platform];
}

/**
 * An https URL, or null. The same test as the API's `isHttpsUrl`
 * (`client-policy.service.ts`), since both fall back to the store listing.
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
