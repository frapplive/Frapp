/**
 * Names a device the way a member would recognise it in Signed-in devices
 * (#6564): "iPhone 17", "Chrome on Windows", "Frapp desktop on Mac".
 *
 * Only labels, never an authority: a client can send anything, and a member
 * who forges one only mislabels their own row. Nothing here keeps an IP
 * address or the raw user agent.
 */

/** Longest label kept, well inside the table's 80-character check. */
const MAX_LABEL = 60;

/**
 * Letters, digits, spaces and the punctuation real model names carry
 * ("Galaxy S24+", "Pixel 9 Pro (XL)", "iPad mini"). Anything else is dropped.
 */
const LABEL_CHARS = /[^\p{L}\p{N} .,'()+\-_/]/gu;

/**
 * The model name the phone app sends in `x-client-device`, cleaned: trimmed,
 * stripped to plain characters, collapsed spaces, at most {@link MAX_LABEL}
 * characters. Null for an absent, non-string or empty value.
 */
export function cleanDeviceLabel(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw
    .slice(0, MAX_LABEL * 2)
    .replace(/\s+/g, ' ')
    .replace(LABEL_CHARS, '')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, MAX_LABEL)
    .trim();
  return clean.length > 0 ? clean : null;
}

const PLATFORM_NAMES: Record<string, string> = {
  ios: 'iPhone',
  android: 'Android phone',
  mac: 'Mac',
  windows: 'Windows',
  linux: 'Linux',
};

/** "iPhone", "Android phone", "Mac": the kind of device, or null. */
export function platformName(platform: string | null): string | null {
  return platform ? (PLATFORM_NAMES[platform] ?? null) : null;
}

/** The browser in a user agent, most specific first (Edge and Opera say Chrome too). */
function browserOf(ua: string): string | null {
  if (/\bEdg(e|A|iOS)?\//.test(ua)) return 'Edge';
  if (/\bOPR\/|\bOpera\b/.test(ua)) return 'Opera';
  if (/\bFirefox\/|\bFxiOS\//.test(ua)) return 'Firefox';
  if (/\bCriOS\/|\bChrome\//.test(ua)) return 'Chrome';
  if (/\bSafari\//.test(ua) && /\bVersion\//.test(ua)) return 'Safari';
  return null;
}

/** The system in a user agent. iPadOS 13+ says Macintosh; that reads as Mac. */
function systemOf(ua: string): string | null {
  if (/\biPhone\b/.test(ua)) return 'iPhone';
  if (/\biPad\b/.test(ua)) return 'iPad';
  if (/\bAndroid\b/.test(ua)) return 'Android';
  if (/\bCrOS\b/.test(ua)) return 'ChromeOS';
  if (/\bWindows\b/.test(ua)) return 'Windows';
  if (/\bMac OS X\b|\bMacintosh\b/.test(ua)) return 'Mac';
  if (/\bLinux\b/.test(ua)) return 'Linux';
  return null;
}

/**
 * "Chrome on Windows" from a browser's user agent, "Chrome" or "Windows"
 * when only one is known, or null. Reads at most the first 512 characters.
 */
export function browserLabel(userAgent: unknown): string | null {
  if (typeof userAgent !== 'string' || userAgent.length === 0) return null;
  const ua = userAgent.slice(0, 512);
  const browser = browserOf(ua);
  const system = systemOf(ua);
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system;
}
