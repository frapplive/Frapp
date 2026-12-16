import { browserLabel, cleanDeviceLabel, platformName } from './device-label';

describe('device labels (#6564)', () => {
  describe('cleanDeviceLabel', () => {
    it('keeps a plain model name', () => {
      expect(cleanDeviceLabel('iPhone 17')).toBe('iPhone 17');
      expect(cleanDeviceLabel('Galaxy S24+')).toBe('Galaxy S24+');
    });

    it('drops markup and control characters and collapses spaces', () => {
      expect(cleanDeviceLabel('  <b>Pixel\n\t9</b>  ')).toBe('bPixel 9/b');
    });

    it('caps the length', () => {
      expect(cleanDeviceLabel('x'.repeat(500))).toHaveLength(60);
    });

    it('is null for nothing usable', () => {
      expect(cleanDeviceLabel(undefined)).toBeNull();
      expect(cleanDeviceLabel(['iPhone'])).toBeNull();
      expect(cleanDeviceLabel('   ')).toBeNull();
      expect(cleanDeviceLabel('<<>>')).toBeNull();
    });
  });

  it('names platforms', () => {
    expect(platformName('ios')).toBe('iPhone');
    expect(platformName('windows')).toBe('Windows');
    expect(platformName(null)).toBeNull();
    expect(platformName('beos')).toBeNull();
  });

  describe('browserLabel', () => {
    it.each([
      [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Chrome on Windows',
      ],
      [
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
        'Safari on Mac',
      ],
      [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
        'Edge on Windows',
      ],
      [
        'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
        'Firefox on Linux',
      ],
      [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1',
        'Chrome on iPhone',
      ],
      [
        'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
        'Chrome on Android',
      ],
    ])('%s', (ua, label) => {
      expect(browserLabel(ua)).toBe(label);
    });

    it('is null for a user agent it cannot read', () => {
      expect(browserLabel('okhttp/4.12.0')).toBeNull();
      expect(browserLabel('')).toBeNull();
      expect(browserLabel(undefined)).toBeNull();
    });
  });
});
