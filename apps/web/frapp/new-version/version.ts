/**
 * Which build of the web app is out, and which one this page is.
 *
 * `/.well-known/` is outside `proxy.ts`'s matcher, so asking costs no
 * session check, and the ring's rewrite answers a beta browser with the beta
 * build's (`lib/release-ring.js`).
 */
const VERSION_PATH = "/.well-known/frapp-version";

/** This page's build: the commit it was made from, empty on a local build. */
export const RUNNING_VERSION = process.env.NEXT_PUBLIC_SENTRY_RELEASE ?? "";

/** The build this browser would be given now, or `null` when it can't say. */
export async function servedVersion(): Promise<string | null> {
  try {
    const response = await fetch(VERSION_PATH, { cache: "no-store" });
    if (!response.ok) return null;
    const { version } = (await response.json()) as { version?: unknown };
    return typeof version === "string" && version ? version : null;
  } catch {
    return null;
  }
}
