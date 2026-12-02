import {
  desktopInstallerInFeed,
  desktopLatestFeed,
  desktopReleaseObject,
  desktopReleasesBucket,
  isDesktopPlatform,
} from './desktop-updates';

describe('desktopReleasesBucket', () => {
  it('gives each deployment its own bucket', () => {
    expect(desktopReleasesBucket('production')).toBe('frapp-live-downloads');
    expect(desktopReleasesBucket('staging')).toBe(
      'frapp-live-downloads-staging',
    );
  });

  it("never names production's bucket outside production", () => {
    expect(desktopReleasesBucket('local')).toBe('frapp-live-downloads-staging');
  });
});

describe('desktopReleaseObject', () => {
  it.each([
    'latest.yml',
    'latest-mac.yml',
    'beta.yml',
    'beta-mac.yml',
    'latest-linux.yml',
    'beta-linux.yml',
    'Frapp-Setup-0.2.0.exe',
    'Frapp-0.2.0-universal.dmg',
    'Frapp-0.2.0-universal-mac.zip',
    'Frapp-Staging-Setup-0.2.0.exe',
    'Frapp-Staging-0.2.0-universal.dmg',
    'Frapp-Staging-0.2.0-universal-mac.zip',
    'Frapp-0.2.0.AppImage',
    'Frapp-Staging-0.2.0.AppImage',
  ])('serves %s from the releases prefix', (file) => {
    expect(desktopReleaseObject(file)).toBe(`desktop/${file}`);
  });

  it.each([
    '',
    'alpha.yml',
    'latest.yml.bak',
    'feeds/0.2.0/latest.yml',
    '../secrets.yml',
    'Frapp-..-x.exe',
    'Frapp-Setup-0.2.0.exe/extra',
    'Frapp Setup 0.2.0.exe',
    'Other-0.2.0.exe',
    'Frapp-0.2.0.sh',
    'Frapp-Setup-0.2.0.exe.blockmap',
    `Frapp-${'1'.repeat(61)}.exe`,
  ])('refuses %j', (file) => {
    expect(desktopReleaseObject(file)).toBeNull();
  });
});

// The two feeds the first signed release published, 2026-11-30.
const WINDOWS_FEED = `version: 0.1.0
files:
  - url: Frapp-Staging-Setup-0.1.0.exe
    sha512: p/34A0mVXKj1txjzonIbqSlixpIWkuyXeL9kp/xEUpQhozj6njcvj9g/k4Zv46FL/6TA4/dwrLE4j54wkxvM7A==
    size: 236418904
path: Frapp-Staging-Setup-0.1.0.exe
sha512: p/34A0mVXKj1txjzonIbqSlixpIWkuyXeL9kp/xEUpQhozj6njcvj9g/k4Zv46FL/6TA4/dwrLE4j54wkxvM7A==
releaseDate: '2026-11-30T21:45:28.773Z'
`;
const MAC_FEED = `version: 0.1.0
files:
  - url: Frapp-Staging-0.1.0-universal-mac.zip
    sha512: /lPSASTlWIxjBSyjtmC8vbZNUkXgqRls/WqwqpzOqDyBY9pH0AvrFFqELCNXVNDRzmAgX5zyPzhkk8zK8quWcA==
    size: 217023683
  - url: Frapp-Staging-0.1.0-universal.dmg
    sha512: KdBJDLMQ7zXb489841D2UN1ILgISqu6T3EPIE9FfOFpgrsYqYMzvKc6qiiP2tfCSkIgu1ModGGri8vYCaD1eTg==
    size: 224132006
path: Frapp-Staging-0.1.0-universal-mac.zip
sha512: /lPSASTlWIxjBSyjtmC8vbZNUkXgqRls/WqwqpzOqDyBY9pH0AvrFFqELCNXVNDRzmAgX5zyPzhkk8zK8quWcA==
releaseDate: '2026-11-30T22:29:51.717Z'
`;

describe('desktopInstallerInFeed', () => {
  it("reads a real Windows feed's version and installer", () => {
    expect(desktopInstallerInFeed(WINDOWS_FEED, 'windows')).toEqual({
      version: '0.1.0',
      file: 'Frapp-Staging-Setup-0.1.0.exe',
    });
  });

  it("picks the disk image from a real Mac feed, not the updater's zip", () => {
    expect(desktopInstallerInFeed(MAC_FEED, 'mac')).toEqual({
      version: '0.1.0',
      file: 'Frapp-Staging-0.1.0-universal.dmg',
    });
  });

  it('answers null when the feed has no installer for the platform', () => {
    expect(desktopInstallerInFeed(WINDOWS_FEED, 'mac')).toBeNull();
    expect(desktopInstallerInFeed('', 'windows')).toBeNull();
    expect(desktopInstallerInFeed('files: []', 'windows')).toBeNull();
  });

  it('never names a file the update route would not serve', () => {
    const feed = 'version: 0.2.0\nfiles:\n  - url: ../secrets/key.exe\n';
    expect(desktopInstallerInFeed(feed, 'windows')).toBeNull();
    expect(
      desktopInstallerInFeed(
        'version: 0.2.0\nfiles:\n  - url: https://evil.example/Frapp-Setup-0.2.0.exe\n',
        'windows',
      ),
    ).toBeNull();
  });

  it('reads the latest channel, per platform', () => {
    expect(desktopLatestFeed('windows')).toBe('latest.yml');
    expect(desktopLatestFeed('mac')).toBe('latest-mac.yml');
    expect(desktopLatestFeed('linux')).toBe('latest-linux.yml');
    expect(isDesktopPlatform('mac')).toBe(true);
    expect(isDesktopPlatform('linux')).toBe(true);
    expect(isDesktopPlatform('android')).toBe(false);
  });

  it('finds the Linux AppImage in its feed', () => {
    const feed =
      'version: 0.1.3100\nfiles:\n  - url: Frapp-Staging-0.1.3100.AppImage\npath: Frapp-Staging-0.1.3100.AppImage\n';
    expect(desktopInstallerInFeed(feed, 'linux')).toEqual({
      version: '0.1.3100',
      file: 'Frapp-Staging-0.1.3100.AppImage',
    });
    expect(desktopInstallerInFeed(feed, 'windows')).toBeNull();
  });
});
