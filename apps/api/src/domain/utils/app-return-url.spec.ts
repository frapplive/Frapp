import {
  expoGoAllowed,
  isAppReturnUrl,
  withQueryParams,
} from './app-return-url';

describe('expoGoAllowed', () => {
  it('is every server but production', () => {
    expect(expoGoAllowed('https://unttyvyfezddlyafcydh.supabase.co')).toBe(
      false,
    );
    expect(expoGoAllowed('http://localhost:54321')).toBe(true);
    expect(expoGoAllowed(undefined)).toBe(true);
  });
});

describe('isAppReturnUrl', () => {
  const dev = { allowExpoGo: true };
  const prod = { allowExpoGo: false };

  it("takes the app's own scheme everywhere", () => {
    expect(isAppReturnUrl('frapp://google-calendar', prod)).toBe(true);
    expect(isAppReturnUrl('frapp://google-calendar', dev)).toBe(true);
  });

  it('takes local Expo Go only where it is allowed', () => {
    for (const url of [
      'exp://localhost:8081/--/preferences',
      'exp://10.0.0.5:8081/--/preferences',
      'exp://172.20.1.1:8081/--/preferences',
    ]) {
      expect(isAppReturnUrl(url, dev)).toBe(true);
      expect(isAppReturnUrl(url, prod)).toBe(false);
    }
  });

  it('refuses web addresses, public Expo Go servers and unsafe characters', () => {
    for (const url of [
      'https://app.frapp.live/preferences',
      'exp://203.0.113.9:8081/--/preferences',
      'frapp://pref erences',
      'frapp://preferences\t',
      `frapp://${'a'.repeat(512)}`,
      '',
    ]) {
      expect(isAppReturnUrl(url, dev)).toBe(false);
    }
  });

  it('refuses a fragment, even with no screens listed', () => {
    // The caller's query would land inside it.
    expect(isAppReturnUrl('frapp://google-calendar#x', dev)).toBe(false);
    expect(isAppReturnUrl('frapp://google-calendar?a=1#x', dev)).toBe(false);
  });

  it("refuses any other app's scheme, a look-alike of its own included", () => {
    expect(isAppReturnUrl('frapp-other://preferences', dev)).toBe(false);
    expect(isAppReturnUrl('other://preferences', dev)).toBe(false);
  });

  describe('with a closed list of screens', () => {
    const routes = ['preferences'] as const;

    it.each([
      'frapp://preferences',
      'frapp:///preferences',
      'frapp://preferences/',
      'frapp://preferences?from=settings',
      'exp://192.168.1.5:8081/--/preferences',
    ])('takes %s', (url) => {
      expect(isAppReturnUrl(url, { ...dev, routes })).toBe(true);
    });

    it.each([
      'frapp://chat',
      'frapp://preferences/../chat',
      'frapp://preferences@evil',
      'frapp://preferences#top',
      'frapp://preferences?a=1#top',
      'exp://192.168.1.5:8081/preferences',
    ])('refuses %s', (url) => {
      expect(isAppReturnUrl(url, { ...dev, routes })).toBe(false);
    });
  });
});

describe('withQueryParams', () => {
  it('starts a query, or adds to the one there', () => {
    expect(withQueryParams('frapp://preferences', { discord: 'pending' })).toBe(
      'frapp://preferences?discord=pending',
    );
    expect(withQueryParams('frapp://x?a=1', { b: '2' })).toBe(
      'frapp://x?a=1&b=2',
    );
  });
});
