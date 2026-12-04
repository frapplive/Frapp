import { normalizeApiBaseUrl } from "@repo/api-sdk";
import type { DesktopPlatform } from "@repo/hooks";

/**
 * The desktop app's versions and installers, read by today's bars and the
 * new Frapp's sidebar alike (open to the new tree in
 * `scripts/web-plumbing-modules.cjs`).
 */

/**
 * Whether the desktop app's version is behind the one everyone is offered
 * (#6593). Plain `1.2.3` versions only (the release assigns them); anything
 * else, such as an unpackaged run's, is never called behind.
 */
export function desktopVersionIsBehind(
  running: string | undefined,
  offered: string | undefined,
): boolean {
  const parts = (version: string | undefined) =>
    /^\d+\.\d+\.\d+$/.test(version ?? "")
      ? (version as string).split(".").map(Number)
      : null;
  const have = parts(running);
  const want = parts(offered);
  if (!have || !want) return false;
  for (let i = 0; i < 3; i += 1) {
    if (have[i] !== want[i]) return (have[i] ?? 0) < (want[i] ?? 0);
  }
  return false;
}

/**
 * The link that downloads the newest installer for a platform
 * (`GET /v1/desktop/downloads/{platform}`), on this environment's API. The
 * same default as the API client (`lib/providers/frapp-client-provider.tsx`).
 */
export function desktopDownloadUrl(platform: DesktopPlatform): string {
  const api = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
  return `${normalizeApiBaseUrl(api)}/v1/desktop/downloads/${platform}`;
}

const SHELL_PLATFORMS = { win32: "windows", darwin: "mac", linux: "linux" } as const;

/** The computer a shell says it runs on, as the downloads route names it, or `null`. */
export function shellDesktopPlatform(platform: string | undefined): DesktopPlatform | null {
  return platform !== undefined && platform in SHELL_PLATFORMS
    ? SHELL_PLATFORMS[platform as keyof typeof SHELL_PLATFORMS]
    : null;
}
