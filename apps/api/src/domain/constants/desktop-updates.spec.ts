import { desktopReleaseObject, desktopReleasesBucket } from './desktop-updates';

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
    'Frapp-Setup-0.2.0.exe',
    'Frapp-0.2.0-universal.dmg',
    'Frapp-0.2.0-universal-mac.zip',
    'Frapp-Staging-Setup-0.2.0.exe',
    'Frapp-Staging-0.2.0-universal.dmg',
    'Frapp-Staging-0.2.0-universal-mac.zip',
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
