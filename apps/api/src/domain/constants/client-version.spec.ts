import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLIENT_VERSION_HEADER as SHARED_CLIENT_VERSION_HEADER } from '@repo/validation';
import { DESKTOP_PLATFORMS } from './desktop-updates';
import {
  CLIENT_PLATFORMS,
  DESKTOP_CLIENT_PLATFORMS,
  CLIENT_VERSION_HEADER,
  clientVersionForLog,
  isBelowMinimum,
  parseClientVersionHeader,
  parseDesktopVersionHeader,
  parseVersionWithBuild,
} from './client-version';

describe('CLIENT_VERSION_HEADER', () => {
  // The API keeps its own literal (the deploy check loads this file
  // standalone); it must stay the name @repo/api-sdk sends.
  it('matches the name the SDK sends', () => {
    expect(CLIENT_VERSION_HEADER).toBe(SHARED_CLIENT_VERSION_HEADER);
  });
});

describe('parseVersionWithBuild', () => {
  it('reads a version with and without a build number', () => {
    expect(parseVersionWithBuild('0.9.0')).toEqual({
      version: [0, 9, 0],
      build: null,
    });
    expect(parseVersionWithBuild('0.9.0+14')).toEqual({
      version: [0, 9, 0],
      build: 14,
    });
  });

  it('pads a short version with zeros', () => {
    expect(parseVersionWithBuild('1')).toEqual({
      version: [1, 0, 0],
      build: null,
    });
    expect(parseVersionWithBuild('1.2+3')).toEqual({
      version: [1, 2, 0],
      build: 3,
    });
  });

  it('ignores surrounding whitespace, as an env value may carry it', () => {
    expect(parseVersionWithBuild(' 0.9.1 ')?.version).toEqual([0, 9, 1]);
  });

  // Each of these is a typo an operator could make in a minimum. A lenient
  // parse would turn it into a different minimum than the one they meant.
  it.each([
    '',
    'v0.9.0',
    '0.9.0-beta.1',
    '0.9.0.1',
    '09.0.0',
    '0.9.0+',
    '0.9.0+01',
    '0.9.x',
    '0..9',
    '1234567890.0.0',
  ])('refuses %j', (raw) => {
    expect(parseVersionWithBuild(raw)).toBeNull();
  });
});

describe('parseClientVersionHeader', () => {
  it('reads both platforms', () => {
    expect(parseClientVersionHeader('ios/0.9.0+12')).toEqual({
      platform: 'ios',
      version: [0, 9, 0],
      build: 12,
    });
    expect(parseClientVersionHeader('android/1.2.3+7')).toEqual({
      platform: 'android',
      version: [1, 2, 3],
      build: 7,
    });
  });

  it('accepts a header without a build number', () => {
    expect(parseClientVersionHeader('ios/0.9.0')?.build).toBeNull();
  });

  it('treats the platform case-insensitively', () => {
    expect(parseClientVersionHeader('iOS/0.9.0')?.platform).toBe('ios');
  });

  it.each([
    [undefined],
    [''],
    ['0.9.0'],
    ['web/0.9.0'],
    ['ios/'],
    ['ios/latest'],
    [['ios/0.9.0', 'ios/0.9.1']],
    [`ios/0.9.0+${'1'.repeat(80)}`],
  ])('returns null for %j', (raw) => {
    expect(parseClientVersionHeader(raw)).toBeNull();
  });
});

describe('parseDesktopVersionHeader (#6611)', () => {
  it.each(['mac', 'windows', 'linux'] as const)(
    'reads the desktop shell on %s',
    (platform) => {
      expect(parseDesktopVersionHeader(`desktop-${platform}/0.4.1`)).toEqual({
        platform,
        version: [0, 4, 1],
        build: null,
      });
    },
  );

  it('ignores case and surrounding space, as the phone parse does', () => {
    expect(parseDesktopVersionHeader(' Desktop-Linux/1.2+3 ')).toEqual({
      platform: 'linux',
      version: [1, 2, 0],
      build: 3,
    });
  });

  it.each([
    ['a phone build', 'ios/0.9.0+12'],
    ['an unknown desktop platform', 'desktop-amiga/1.0.0'],
    ['a bare platform', 'windows/1.0.0'],
    ['a pre-release tag', 'desktop-mac/0.4.1-beta.1'],
    ['no version', 'desktop-mac/'],
    ['no slash', 'desktop-mac'],
    ['a repeated header', ['desktop-mac/1.0.0', 'desktop-mac/2.0.0']],
    ['an over-long value', `desktop-mac/${'1'.repeat(80)}`],
    ['nothing', undefined],
  ])('refuses %s', (_label, raw) => {
    expect(parseDesktopVersionHeader(raw)).toBeNull();
  });

  // This file can't import the published list (the deploy check loads it
  // standalone), so a platform added there must be added here too, or its
  // members are recorded as `web`.
  it('names the platforms desktop builds are published for', () => {
    expect([...DESKTOP_CLIENT_PLATFORMS].sort()).toEqual(
      [...DESKTOP_PLATFORMS].sort(),
    );
  });

  // The policy and the staging floor govern store builds only: a desktop
  // value must read as no phone header at all, so both answer "supported".
  it('is never read as a phone build', () => {
    expect(parseClientVersionHeader('desktop-windows/0.4.1')).toBeNull();
  });
});

describe('isBelowMinimum', () => {
  const v = (raw: string) => parseVersionWithBuild(raw)!;

  it('compares versions part by part, numerically', () => {
    expect(isBelowMinimum(v('0.9.0'), v('0.9.1'))).toBe(true);
    expect(isBelowMinimum(v('0.9.9'), v('0.10.0'))).toBe(true);
    expect(isBelowMinimum(v('0.10.0'), v('0.9.9'))).toBe(false);
    expect(isBelowMinimum(v('1.0.0'), v('0.99.99'))).toBe(false);
  });

  it('lets an equal version through when the minimum names no build', () => {
    expect(isBelowMinimum(v('0.9.0+3'), v('0.9.0'))).toBe(false);
  });

  it('compares builds on an equal version when the minimum names one', () => {
    expect(isBelowMinimum(v('0.9.0+13'), v('0.9.0+14'))).toBe(true);
    expect(isBelowMinimum(v('0.9.0+14'), v('0.9.0+14'))).toBe(false);
    expect(isBelowMinimum(v('0.9.0+15'), v('0.9.0+14'))).toBe(false);
  });

  it('ignores the build once the versions differ', () => {
    expect(isBelowMinimum(v('0.9.1+1'), v('0.9.0+14'))).toBe(false);
    expect(isBelowMinimum(v('0.8.9+99'), v('0.9.0+1'))).toBe(true);
  });

  it('fails open when the client reported no build and the minimum needs one', () => {
    expect(isBelowMinimum(v('0.9.0'), v('0.9.0+14'))).toBe(false);
  });
});

describe('clientVersionForLog', () => {
  it('writes back the parsed build, with and without a build number', () => {
    expect(clientVersionForLog('ios/0.9.0+12')).toBe('ios/0.9.0+12');
    expect(clientVersionForLog('android/1.2')).toBe('android/1.2.0');
    expect(clientVersionForLog(' Android/1.2.3 ')).toBe('android/1.2.3');
  });

  it('writes back a desktop shell the same way (#6611)', () => {
    expect(clientVersionForLog('desktop-windows/0.4.1')).toBe(
      'desktop-windows/0.4.1',
    );
    expect(clientVersionForLog('Desktop-Mac/0.4')).toBe('desktop-mac/0.4.0');
  });

  it('is absent when no header was sent', () => {
    expect(clientVersionForLog(undefined)).toBeUndefined();
  });

  // The log line is JSON, but the value is still caller-chosen text. Only the
  // parsed parts are ever written, so nothing the caller typed reaches it.
  it.each([
    ['a malformed version', 'ios/latest'],
    ['an unknown platform', 'windows/1.0.0'],
    ['a newline smuggled into the value', 'ios/1.0.0\n[Nest] forged line'],
    ['a repeated header', ['ios/1.0.0', 'ios/2.0.0']],
    ['an empty value', ''],
  ])('records %s as invalid, never the raw value', (_label, raw) => {
    expect(clientVersionForLog(raw)).toBe('invalid');
  });
});

// `expo.version` is what every native build reports in `X-Client-Version`
// (`apps/mobile/lib/client-version.ts`), and it is edited on every native
// change. A shape this parser refuses, such as a `-beta.1` tag, reads as no
// header, which the policy treats as supported. Android accepts any
// `versionName`, so that build would ship, and no minimum could ever retire it.
describe('the version the mobile app ships', () => {
  const appJson = JSON.parse(
    readFileSync(join(__dirname, '../../../../mobile/app.json'), 'utf8'),
  ) as { expo: { version: string } };

  it.each(CLIENT_PLATFORMS)('parses as the %s header', (platform) => {
    const expected = parseVersionWithBuild(appJson.expo.version);
    expect(expected).not.toBeNull();
    expect(
      parseClientVersionHeader(`${platform}/${appJson.expo.version}+1`),
    ).toEqual({ platform, version: expected?.version, build: 1 });
  });
});
