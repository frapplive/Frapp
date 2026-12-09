import { PRODUCTION_APP_ORIGIN } from '@repo/validation';
import {
  CORS_ALLOWED_ORIGINS,
  DASHBOARD_DEV_ORIGIN,
  STAGING_APP_ORIGIN,
} from './cors.options';
import { requestApp, requestAppSeen, requestAppVersion } from './request-app';

function req(headers: Record<string, string | string[]>) {
  return { headers };
}

describe('requestApp (#593)', () => {
  it('labels a native build by its client-version header', () => {
    expect(requestApp(req({ 'x-client-version': 'ios/0.9.0+12' }))).toBe(
      'mobile',
    );
    expect(requestApp(req({ 'x-client-version': 'android/0.9.0' }))).toBe(
      'mobile',
    );
  });

  it('prefers the client-version header over an Origin', () => {
    expect(
      requestApp(
        req({
          'x-client-version': 'android/0.9.0+2',
          origin: PRODUCTION_APP_ORIGIN,
        }),
      ),
    ).toBe('mobile');
  });

  it.each([PRODUCTION_APP_ORIGIN, STAGING_APP_ORIGIN, DASHBOARD_DEV_ORIGIN])(
    'labels the dashboard origin %s web',
    (origin) => {
      expect(requestApp(req({ origin }))).toBe('web');
    },
  );

  it('labels every origin CORS admits, except Expo web and the marketing site, as web', () => {
    // The dashboard's origins and the CORS allowlist share their constants;
    // this catches an origin added to the allowlist and not to the label.
    // The marketing site calls only the waitlist (#6138) and is not the app.
    const admitted = new Set(Object.values(CORS_ALLOWED_ORIGINS).flat());
    const unlabelled = [...admitted].filter(
      (origin) => requestApp(req({ origin })) !== 'web',
    );
    expect(unlabelled.sort()).toEqual(
      [
        'http://localhost:3002',
        'https://frapp.live',
        'https://staging.frapp.live',
        'https://www.frapp.live',
      ].sort(),
    );
  });

  // The desktop shell loads the hosted dashboard, so its requests stay `web`
  // here: PostHog's `app` doesn't change, and the policy and the build log
  // read the desktop value apart (#6611).
  it('labels the desktop app web, as the dashboard it loads', () => {
    expect(
      requestApp(
        req({
          'x-client-version': 'desktop-windows/0.4.1',
          origin: PRODUCTION_APP_ORIGIN,
        }),
      ),
    ).toBe('web');
  });

  it.each([
    ['Expo web', { origin: 'http://localhost:3002' }],
    ['another origin', { origin: 'https://evil.example' }],
    ['a malformed client version', { 'x-client-version': 'web/1.0.0' }],
    ['no headers at all', {}],
  ])('labels %s with no app', (_label, headers) => {
    expect(requestApp(req(headers))).toBeUndefined();
  });
});

describe('requestAppVersion', () => {
  it('reads the store version and build PostHog names them', () => {
    expect(
      requestAppVersion(req({ 'x-client-version': 'ios/0.11.0+19' })),
    ).toEqual({ version: '0.11.0', build: '19' });
  });

  it('keeps a short version as the client wrote it, as the SDK does, and a missing build null', () => {
    expect(
      requestAppVersion(req({ 'x-client-version': 'android/0.11' })),
    ).toEqual({ version: '0.11', build: null });
  });

  it.each([
    ['no header', {}],
    ['a malformed header', { 'x-client-version': 'ios/latest' }],
    ['an unknown platform', { 'x-client-version': 'web/0.11.0+19' }],
    ['the desktop app', { 'x-client-version': 'desktop-mac/0.4.1' }],
    ['the dashboard', { origin: PRODUCTION_APP_ORIGIN }],
  ])('is undefined for %s', (_label, headers) => {
    expect(requestAppVersion(req(headers))).toBeUndefined();
  });
});

describe('requestAppSeen (#6611)', () => {
  it('reads the phone app, its platform, version as sent and build', () => {
    expect(requestAppSeen(req({ 'x-client-version': 'ios/0.13+19' }))).toEqual({
      app: 'mobile',
      platform: 'ios',
      version: '0.13',
      build: 19,
    });
    expect(
      requestAppSeen(req({ 'x-client-version': 'android/0.13.2' })),
    ).toEqual({
      app: 'mobile',
      platform: 'android',
      version: '0.13.2',
      build: null,
    });
  });

  it.each(['mac', 'windows', 'linux'] as const)(
    'reads the desktop app on %s, ahead of the dashboard Origin it also sends',
    (platform) => {
      expect(
        requestAppSeen(
          req({
            'x-client-version': `desktop-${platform}/0.4.1`,
            origin: PRODUCTION_APP_ORIGIN,
          }),
        ),
      ).toEqual({ app: 'desktop', platform, version: '0.4.1', build: null });
    },
  );

  it.each([PRODUCTION_APP_ORIGIN, STAGING_APP_ORIGIN, DASHBOARD_DEV_ORIGIN])(
    'reads the dashboard at %s as web, with no platform or version',
    (origin) => {
      expect(requestAppSeen(req({ origin }))).toEqual({
        app: 'web',
        platform: null,
        version: null,
        build: null,
      });
    },
  );

  it('falls back to the dashboard Origin when the desktop value is malformed', () => {
    expect(
      requestAppSeen(
        req({
          'x-client-version': 'desktop-windows/0.4.1-beta',
          origin: PRODUCTION_APP_ORIGIN,
        }),
      ),
    ).toEqual({ app: 'web', platform: null, version: null, build: null });
  });

  it.each([
    ['no headers at all', {}],
    ['Expo web', { origin: 'http://localhost:3002' }],
    ['another origin', { origin: 'https://evil.example' }],
    [
      'an unknown desktop platform',
      { 'x-client-version': 'desktop-amiga/1.0' },
    ],
    ['a repeated header', { 'x-client-version': ['ios/1.0.0', 'ios/2.0.0'] }],
  ])('places %s in no app', (_label, headers) => {
    expect(requestAppSeen(req(headers))).toBeNull();
  });
});
