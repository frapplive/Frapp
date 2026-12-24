import { getRecorder } from "@repo/observability/identified-posthog";

/**
 * Goes on to another address by a full page load that nobody asked for, so the
 * recorder doesn't say they left the page under it before it was there.
 */
export function goOnTo(address: string): void {
  getRecorder()?.goingOn();
  window.location.replace(address);
}
