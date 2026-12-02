/**
 * Where the desktop apps' releases are kept (#4843, ADR-29 decision 8). There
 * are two apps, Frapp and Frapp Staging (ADR-29, note of 2026-11-30), and
 * each environment keeps its own app's releases in its own private Google
 * Cloud Storage bucket, in its own project: the `Desktop release` workflow
 * writes it (`scripts/ci/desktop-publish.mjs`, which names the same buckets
 * and prefix) and it is read only through that environment's
 * `GET /v1/desktop/updates/:file`. So the staging API can hand out nothing
 * from production's bucket, and the reverse.
 */
export const DESKTOP_RELEASES_BUCKETS = {
  production: 'frapp-live-downloads',
  staging: 'frapp-live-downloads-staging',
} as const;

/**
 * The bucket this deployment serves. Anything that isn't production reads
 * staging's: a laptop or a CI runner has no Google identity, so it reaches
 * neither bucket and the route answers 503 there, and the one name it must
 * never hold is production's.
 */
export function desktopReleasesBucket(
  environment: 'production' | 'staging' | 'local',
): string {
  return environment === 'production'
    ? DESKTOP_RELEASES_BUCKETS.production
    : DESKTOP_RELEASES_BUCKETS.staging;
}

export const DESKTOP_RELEASES_PREFIX = 'desktop';

/** What an installed app reads to learn the newest version, per channel and OS. */
const FEED = /^(latest|beta)(-mac|-linux)?\.yml$/;
/**
 * A release's own files, as the packaging files in `apps/desktop` name them:
 * `Frapp-Setup-0.2.0.exe`, `Frapp-0.2.0-universal.dmg` and
 * `Frapp-0.2.0-universal-mac.zip`, and Frapp Staging's
 * `Frapp-Staging-Setup-0.2.0.exe` and the like. Linux (#6550) is one
 * AppImage, `Frapp-0.2.0.AppImage`. A release whose files are named otherwise
 * is refused before it uploads (`SERVED_FILE` in
 * `scripts/ci/desktop-publish.mjs`, which a test holds equal to this).
 */
const RELEASE_FILE = /^Frapp-[A-Za-z0-9.-]{1,60}\.(exe|dmg|zip|AppImage)$/;

/**
 * The bucket object a requested file name stands for, or null when the name
 * is not one a release publishes. Only a bare file name passes, so nothing
 * outside the releases prefix (the kept per-version feeds included) can be
 * asked for.
 */
export function desktopReleaseObject(file: string): string | null {
  if (!FEED.test(file) && !RELEASE_FILE.test(file)) return null;
  if (file.includes('..')) return null;
  return `${DESKTOP_RELEASES_PREFIX}/${file}`;
}

/** The computers a desktop app is published for. */
export const DESKTOP_PLATFORMS = ['windows', 'mac', 'linux'] as const;
export type DesktopPlatform = (typeof DESKTOP_PLATFORMS)[number];

export function isDesktopPlatform(value: string): value is DesktopPlatform {
  return (DESKTOP_PLATFORMS as readonly string[]).includes(value);
}

const LATEST_FEED: Record<DesktopPlatform, string> = {
  windows: 'latest.yml',
  mac: 'latest-mac.yml',
  linux: 'latest-linux.yml',
};

/**
 * The feed that says which version everyone gets on a platform: the `latest`
 * channel, never `beta`, so a download is the version installed apps are on.
 */
export function desktopLatestFeed(platform: DesktopPlatform): string {
  return LATEST_FEED[platform];
}

/** What a person downloads to install: the installer, not the updater's zip. */
const INSTALLER: Record<DesktopPlatform, string> = {
  windows: '.exe',
  mac: '.dmg',
  linux: '.AppImage',
};

/**
 * The version a feed names and its installer for a platform, or null when
 * the feed names none this API would serve. A feed is the small YAML file
 * electron-builder writes (`version: 0.2.0`, then each file under `url:`);
 * only those two keys are read, so no YAML parser is needed.
 */
export function desktopInstallerInFeed(
  feed: string,
  platform: DesktopPlatform,
): { version: string; file: string } | null {
  const version = /^version:\s*['"]?([0-9A-Za-z.+-]{1,40})['"]?\s*$/m.exec(
    feed,
  )?.[1];
  if (!version) return null;
  for (const match of feed.matchAll(
    /^\s*(?:-\s*)?url:\s*['"]?(\S+?)['"]?\s*$/gm,
  )) {
    const file = match[1];
    if (file.endsWith(INSTALLER[platform]) && desktopReleaseObject(file)) {
      return { version, file };
    }
  }
  return null;
}
