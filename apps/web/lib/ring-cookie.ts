import type { ReleaseRing } from "@repo/hooks";
import { APP_HOST, RING_COOKIE, RING_COOKIE_BETA } from "./release-ring.js";

/*
 * The browser's side of the ring cookie. Apart from the hook that follows it
 * (`follow-release-ring.ts`), because error and usage reporting read it
 * before the app itself loads.
 */

/**
 * Renewed each time a beta build reads its member's ring. Only an app that
 * opens can clear the cookie, so this is how long a member taken off beta
 * waits when the beta build won't open for them.
 */
const TWO_DAYS_SECONDS = 2 * 24 * 60 * 60;

/** The ring whose build this page came from, or `null` off `APP_HOST`. */
export function servedReleaseRing(): ReleaseRing | null {
  if (typeof window === "undefined" || window.location.host !== APP_HOST) {
    return null;
  }
  const beta = document.cookie
    .split("; ")
    .includes(`${RING_COOKIE}=${RING_COOKIE_BETA}`);
  return beta ? "beta" : "stable";
}

/**
 * Asks for `ring`'s build from the next request on, or keeps it for another
 * two days. Returns whether that changed the build, so a browser that refuses the
 * cookie is never reloaded for it.
 */
export function requestReleaseRing(ring: ReleaseRing): boolean {
  const served = servedReleaseRing();
  if (served === null) return false;
  const maxAge = ring === "beta" ? TWO_DAYS_SECONDS : 0;
  document.cookie = `${RING_COOKIE}=${RING_COOKIE_BETA}; Path=/; Max-Age=${maxAge}; Secure; SameSite=Lax`;
  return served !== ring && servedReleaseRing() === ring;
}
