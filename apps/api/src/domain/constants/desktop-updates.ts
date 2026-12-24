/**
 * Where the desktop app's releases are kept (#4843): one private Google Cloud
 * Storage bucket, in production's project. The `Desktop release` workflow
 * writes it (`scripts/ci/desktop-publish.mjs`, which names the same bucket
 * and prefix) and it is read only through `GET /v1/desktop/updates/:file` on
 * production.
 */
export const DESKTOP_RELEASES_BUCKET = 'frapp-live-downloads';

export const DESKTOP_RELEASES_PREFIX = 'desktop';

/** What an installed app reads to learn the newest version, per channel and OS. */
const FEED = /^(latest|beta)(-mac|-linux)?\.yml$/;
/**
 * A release's own files, as the packaging files in `apps/desktop` name them:
 * `Frapp-Setup-0.2.0.exe`, `Frapp-0.2.0-universal.dmg` and
 * `Frapp-0.2.0-universal-mac.zip`. Linux (#6550) is one AppImage, `Frapp-0.2.0.AppImage`. A release whose files are named otherwise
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
