import { STORE_LISTING_URLS, type NativePlatform } from "@repo/validation";

/**
 * Where a phone gets the app (2026-11-19): the one link every "Get the app"
 * button on the web follows, on the invite hand-off, the phone dashboard's Get
 * the app card and the check-in page. Null off a phone.
 *
 * The store listing (`STORE_LISTING_URLS`, which says which store lists the
 * app publicly), or `NEXT_PUBLIC_IOS_INSTALL_URL` /
 * `NEXT_PUBLIC_ANDROID_INSTALL_URL` where one is set, such as Play's tester
 * page during its closed test (public, inlined at build, so a changed value
 * reaches the page at the next web deploy). Malformed, the listing too.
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
