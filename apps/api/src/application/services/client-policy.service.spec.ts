import {
  PRODUCTION_NATIVE_APP,
  STAGING_NATIVE_APP,
  STORE_LISTING_URLS,
} from '@repo/validation';

// Frapp Staging's links are staging settings, never code (2026-12-07).
const STAGING_TESTFLIGHT_URL = 'https://testflight.apple.com/join/example';
const STAGING_LINKS = { MOBILE_UPDATE_URL_IOS: STAGING_TESTFLIGHT_URL };
import {
  resolveClientPolicy,
  validateClientPolicyEnv,
} from './client-policy.service';

describe('resolveClientPolicy', () => {
  it('requires nothing when no minimum is set', () => {
    expect(resolveClientPolicy('ios/0.0.1+1', {})).toEqual({
      updateRequired: false,
      updateUrl: STORE_LISTING_URLS.ios,
    });
  });

  it('requires an update below the platform minimum', () => {
    const env = { MOBILE_MIN_VERSION_IOS: '0.9.1' };
    expect(resolveClientPolicy('ios/0.9.0+40', env).updateRequired).toBe(true);
    expect(resolveClientPolicy('ios/0.9.1+1', env).updateRequired).toBe(false);
  });

  it('applies each platform its own minimum', () => {
    const env = {
      MOBILE_MIN_VERSION_IOS: '0.9.1',
      MOBILE_MIN_VERSION_ANDROID: '0.9.0+14',
    };
    expect(resolveClientPolicy('android/0.9.0+14', env).updateRequired).toBe(
      false,
    );
    expect(resolveClientPolicy('android/0.9.0+13', env).updateRequired).toBe(
      true,
    );
    expect(resolveClientPolicy('ios/0.9.0+99', env).updateRequired).toBe(true);
  });

  it('answers with the platform store listing by default', () => {
    expect(resolveClientPolicy('android/0.9.0+1', {}).updateUrl).toBe(
      STORE_LISTING_URLS.android,
    );
  });

  it('answers with a configured link instead, per platform', () => {
    const env = {
      MOBILE_UPDATE_URL_IOS: ' https://testflight.apple.com/join/abc123 ',
    };
    expect(resolveClientPolicy('ios/0.9.0', env).updateUrl).toBe(
      'https://testflight.apple.com/join/abc123',
    );
    expect(resolveClientPolicy('android/0.9.0', env).updateUrl).toBe(
      STORE_LISTING_URLS.android,
    );
  });

  // FRAPP-MOBILE-1N / 1P (2026-12-01): staging had no link set, so an old
  // Frapp Staging iPhone would have been sent to the store app's listing.
  it("sends Frapp Staging to staging's own TestFlight link", () => {
    expect(
      resolveClientPolicy('ios/0.14.0+23', STAGING_LINKS, STAGING_NATIVE_APP),
    ).toEqual({ updateRequired: false, updateUrl: STAGING_TESTFLIGHT_URL });
    expect(
      resolveClientPolicy(
        'ios/0.14.0+23',
        { ...STAGING_LINKS, MOBILE_MIN_VERSION_IOS: '0.15.0+27' },
        STAGING_NATIVE_APP,
      ),
    ).toEqual({ updateRequired: true, updateUrl: STAGING_TESTFLIGHT_URL });
  });

  it('never sends Frapp Staging to the store listing where it has no link', () => {
    for (const header of ['ios/0.14.0+23', 'android/0.15.0+14']) {
      expect(
        resolveClientPolicy(header, {}, STAGING_NATIVE_APP).updateUrl,
      ).toBeNull();
    }
  });

  // A hand-set minimum with nowhere to send the member would strand them on a
  // screen with no button, so it waits for a link like the floor does.
  it('blocks nothing on a platform with no link, even below a hand-set minimum', () => {
    expect(
      resolveClientPolicy(
        'ios/0.14.0+23',
        { MOBILE_MIN_VERSION_IOS: '0.15.0+27' },
        STAGING_NATIVE_APP,
      ),
    ).toEqual({ updateRequired: false, updateUrl: null });
  });

  it("lets a configured link override the app's own", () => {
    const env = {
      MOBILE_UPDATE_URL_ANDROID:
        'https://play.google.com/apps/testing/live.frapp.mobile.staging',
    };
    expect(
      resolveClientPolicy('android/0.15.0+14', env, STAGING_NATIVE_APP)
        .updateUrl,
    ).toBe('https://play.google.com/apps/testing/live.frapp.mobile.staging');
  });

  // Boot validation refuses both, so these can only arrive by a path around it
  // (a test harness, a future caller). The policy must still fail open.
  it('treats a malformed minimum as none, and a non-https link as unset', () => {
    const env = {
      MOBILE_MIN_VERSION_IOS: 'latest',
      MOBILE_UPDATE_URL_IOS: 'https:testflight.apple.com/join/abc123',
    };
    expect(resolveClientPolicy('ios/0.0.1', env)).toEqual({
      updateRequired: false,
      updateUrl: STORE_LISTING_URLS.ios,
    });
  });

  it.each([
    [undefined],
    [''],
    ['web/1.0.0'],
    ['ios/latest'],
    [['ios/0.1.0', 'ios/0.1.0']],
  ])('fails open with no link for an unreadable header (%j)', (header) => {
    expect(
      resolveClientPolicy(header, { MOBILE_MIN_VERSION_IOS: '99.0.0' }),
    ).toEqual({ updateRequired: false, updateUrl: null });
  });
});

describe('resolveClientPolicy with a staging floor (#6487)', () => {
  const floor = { version: [0, 15, 0] as const, build: 27 };

  it('tells a build below the floor to update, and sends it to the link', () => {
    expect(
      resolveClientPolicy(
        'ios/0.14.0+23',
        STAGING_LINKS,
        STAGING_NATIVE_APP,
        floor,
      ),
    ).toEqual({ updateRequired: true, updateUrl: STAGING_TESTFLIGHT_URL });
    expect(
      resolveClientPolicy(
        'ios/0.15.0+27',
        STAGING_LINKS,
        STAGING_NATIVE_APP,
        floor,
      ).updateRequired,
    ).toBe(false);
  });

  it('takes the higher of the floor and the hand-set minimum', () => {
    const env = { ...STAGING_LINKS, MOBILE_MIN_VERSION_IOS: '0.16.0' };
    expect(
      resolveClientPolicy('ios/0.15.0+30', env, STAGING_NATIVE_APP, floor)
        .updateRequired,
    ).toBe(true);
    expect(
      resolveClientPolicy(
        'ios/0.14.0+23',
        { ...STAGING_LINKS, MOBILE_MIN_VERSION_IOS: '0.1.0' },
        STAGING_NATIVE_APP,
        floor,
      ).updateRequired,
    ).toBe(true);
  });

  // Without a link set, blocking would leave the member on a screen with no
  // button, so the floor waits for one.
  it('applies no floor where there is no link to send the member to', () => {
    expect(
      resolveClientPolicy('android/0.14.0+23', {}, STAGING_NATIVE_APP, floor),
    ).toEqual({ updateRequired: false, updateUrl: null });
    expect(
      resolveClientPolicy(
        'android/0.14.0+23',
        {
          MOBILE_UPDATE_URL_ANDROID:
            'https://play.google.com/apps/internaltest/1',
        },
        STAGING_NATIVE_APP,
        floor,
      ).updateRequired,
    ).toBe(true);
  });
});

describe('validateClientPolicyEnv', () => {
  it('passes an empty environment', () => {
    expect(validateClientPolicyEnv({})).toEqual([]);
  });

  // WHATWG URL parsing fills in the missing `//` for special schemes, so this
  // parses as https. The app keeps only a literal `https://` link, so the
  // server has to refuse it rather than serve a link the app will drop.
  it('refuses an https link without its slashes', () => {
    expect(
      validateClientPolicyEnv({
        MOBILE_UPDATE_URL_IOS: 'https:testflight.apple.com/join/abc123',
      }),
    ).toEqual([expect.stringContaining('MOBILE_UPDATE_URL_IOS')]);
  });

  it('reports each bad value once', () => {
    expect(
      validateClientPolicyEnv({
        MOBILE_MIN_VERSION_IOS: '1.0.0.0',
        MOBILE_MIN_VERSION_ANDROID: '1.0.0',
        MOBILE_UPDATE_URL_IOS: 'not a url',
        MOBILE_UPDATE_URL_ANDROID:
          'https://play.google.com/store/apps/details?id=live.frapp.mobile',
      }),
    ).toEqual([
      expect.stringContaining('MOBILE_MIN_VERSION_IOS'),
      expect.stringContaining('MOBILE_UPDATE_URL_IOS'),
    ]);
  });
});

describe('resolveClientPolicy on a moved staging (#7334)', () => {
  const env = {
    MOBILE_UPDATE_URL_IOS: 'https://testflight.apple.com/join/example',
  };

  it('sends every build to the app the chapter moved to, newest included', () => {
    expect(
      resolveClientPolicy(
        'ios/99.0.0+999',
        env,
        STAGING_NATIVE_APP,
        null,
        PRODUCTION_NATIVE_APP,
      ),
    ).toEqual({ updateRequired: true, updateUrl: STORE_LISTING_URLS.ios });
    expect(
      resolveClientPolicy(
        'android/0.1.0+1',
        {},
        STAGING_NATIVE_APP,
        null,
        PRODUCTION_NATIVE_APP,
      ),
    ).toEqual({ updateRequired: true, updateUrl: STORE_LISTING_URLS.android });
  });

  it('blocks nothing without a version header to name a platform', () => {
    expect(
      resolveClientPolicy(
        undefined,
        env,
        STAGING_NATIVE_APP,
        null,
        PRODUCTION_NATIVE_APP,
      ),
    ).toEqual({ updateRequired: false, updateUrl: null });
  });
});
