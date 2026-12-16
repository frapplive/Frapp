import {
  PRODUCTION_APP_ORIGIN,
  type ClientAnalyticsApp,
} from '@repo/validation';
import {
  CLIENT_VERSION_HEADER,
  parseClientVersionHeader,
  parseDesktopVersionHeader,
} from '#domain/constants/client-version';
import type { AppSeen, DeviceSeen } from '#domain/entities';
import {
  browserLabel,
  cleanDeviceLabel,
  platformName,
} from '#domain/utils/device-label';
import { getHeaderValue } from '../types/request-context.types';
import type { RequestContext } from '../types/request-context.types';
import type { AnalyticsAppVersion } from '../../application/services/analytics.service';
import { DASHBOARD_DEV_ORIGIN, STAGING_APP_ORIGIN } from './cors.options';

/**
 * Browser origins of the web dashboard: production, staging, and its local
 * dev server, as the CORS allowlist names them (`cors.options.ts`). Not the
 * allowlist's Expo web origin, which is the mobile codebase in a browser.
 */
const DASHBOARD_ORIGINS: ReadonlySet<string> = new Set([
  PRODUCTION_APP_ORIGIN,
  STAGING_APP_ORIGIN,
  DASHBOARD_DEV_ORIGIN,
]);

/**
 * Which app sent this request, for labelling a server-side analytics event
 * (#593), read from what the clients already send:
 *
 *  - `mobile` when `X-Client-Version` parses. Native store and dev builds send
 *    it (#2526); Expo Go doesn't.
 *  - `web` when `Origin` is the dashboard's. A browser sends `Origin` on every
 *    cross-origin request, and the dashboard calls the API cross-origin; the
 *    native apps send none.
 *  - otherwise `undefined`: a server-side Next.js call, Expo Go, or a client
 *    this can't place.
 *
 * A label, not an authority: a non-browser client can set either header.
 */
export function requestApp(
  request: Pick<RequestContext, 'headers'>,
): ClientAnalyticsApp | undefined {
  if (parseClientVersionHeader(request.headers[CLIENT_VERSION_HEADER])) {
    return 'mobile';
  }
  const origin = getHeaderValue(request.headers, 'origin');
  if (origin && DASHBOARD_ORIGINS.has(origin)) return 'web';
  return undefined;
}

/**
 * The mobile build that sent this request, for stamping a server-side
 * analytics event with PostHog's own `$app_version` / `$app_build`: the same
 * keys `posthog-react-native` puts on the events it sends itself, so one
 * breakdown splits screens and server events alike by build. Read from
 * `X-Client-Version` (`ios/0.11.0+19` gives `0.11.0` and `19`, `android/0.13`
 * gives `0.13` and no build); `undefined`
 * when the header is absent or doesn't parse, which is the web dashboard,
 * Expo Go and anything older than #2526.
 *
 * Like `requestApp`, a label, not an authority.
 */
export function requestAppVersion(
  request: Pick<RequestContext, 'headers'>,
): AnalyticsAppVersion | undefined {
  const raw = request.headers[CLIENT_VERSION_HEADER];
  const parsed = parseClientVersionHeader(raw);
  if (!parsed || typeof raw !== 'string') return undefined;
  return {
    version: versionAsSent(raw),
    build: parsed.build === null ? null : String(parsed.build),
  };
}

/**
 * Which app sent this request, its kind of device and its version, for
 * `member_app_seen` (#6611), or null for a request from no app this can
 * place (a server-side Next.js call, Expo Go, a script):
 *
 *  - `mobile` when `X-Client-Version` parses as a store build, with its
 *    platform, version and build.
 *  - `desktop` when it parses as the desktop shell's value, which the web
 *    app inside the shell sends (`desktop-windows/0.4.1`). Checked before
 *    `Origin`, since the shell loads the hosted dashboard and sends its
 *    `Origin` too.
 *  - `web` when `Origin` is the dashboard's, with no platform or version.
 *
 * A label, not an authority, like `requestApp`: a member who forges the
 * header only mislabels their own row.
 */
export function requestAppSeen(
  request: Pick<RequestContext, 'headers'>,
): AppSeen | null {
  const raw = request.headers[CLIENT_VERSION_HEADER];
  if (typeof raw === 'string') {
    const phone = parseClientVersionHeader(raw);
    if (phone) {
      return {
        app: 'mobile',
        platform: phone.platform,
        version: versionAsSent(raw),
        build: phone.build,
      };
    }
    const desktop = parseDesktopVersionHeader(raw);
    if (desktop) {
      return {
        app: 'desktop',
        platform: desktop.platform,
        version: versionAsSent(raw),
        build: desktop.build,
      };
    }
  }
  const origin = getHeaderValue(request.headers, 'origin');
  if (origin && DASHBOARD_ORIGINS.has(origin)) {
    return { app: 'web', platform: null, version: null, build: null };
  }
  return null;
}

/** Lower-case, as Node exposes it; `@repo/validation` names it for the SDK. */
const CLIENT_DEVICE_HEADER = 'x-client-device';

/**
 * What this request says about its device, for `member_devices` (#6564), or
 * null for a request from no app this can place, as {@link requestAppSeen}:
 *
 *  - the phone app: the model it sends in `x-client-device` ("iPhone 17"),
 *    else the kind of phone ("iPhone", "Android phone");
 *  - the desktop app: "Frapp desktop on Mac";
 *  - the web: the browser and system from `User-Agent` ("Chrome on Windows").
 *
 * A label, not an authority, like the rest of this file.
 */
export function requestDevice(
  request: Pick<RequestContext, 'headers'>,
): DeviceSeen | null {
  const seen = requestAppSeen(request);
  if (!seen) return null;
  if (seen.app === 'mobile') {
    return {
      app: 'mobile',
      platform: seen.platform,
      label:
        cleanDeviceLabel(
          getHeaderValue(request.headers, CLIENT_DEVICE_HEADER),
        ) ?? platformName(seen.platform),
    };
  }
  if (seen.app === 'desktop') {
    const system = platformName(seen.platform);
    return {
      app: 'desktop',
      platform: seen.platform,
      label: system ? `Frapp desktop on ${system}` : 'Frapp desktop',
    };
  }
  return {
    app: 'web',
    platform: null,
    label: browserLabel(getHeaderValue(request.headers, 'user-agent')),
  };
}

/**
 * The version as the client wrote it, not the parsed parts re-joined: the
 * SDK sends `nativeApplicationVersion` unpadded, so `0.13` must stay `0.13`
 * here too or one build splits into two `$app_version` values. Only for a
 * header that has already parsed, which limits it to digits and dots.
 */
function versionAsSent(raw: string): string {
  return raw
    .slice(raw.indexOf('/') + 1)
    .split('+')[0]
    .trim();
}
