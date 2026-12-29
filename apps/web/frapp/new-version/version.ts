/**
 * Which build of the web app is out, and which one this page is.
 *
 * The ring's rewrite answers a beta browser with the beta build's
 * (`lib/release-ring.js`). So it can't live under `/.well-known/`, which
 * Vercel never rewrites: a beta page would be told of the released build.
 */
const VERSION_PATH = "/frapp-version";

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
