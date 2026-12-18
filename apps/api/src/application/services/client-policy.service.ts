import { Injectable } from '@nestjs/common';
import {
  CLIENT_PLATFORMS,
  type ClientPlatform,
  isBelowMinimum,
  parseClientVersionHeader,
  parseVersionWithBuild,
  type VersionWithBuild,
} from '#domain/constants/client-version';
import { type NativeApp, PRODUCTION_NATIVE_APP } from '@repo/validation';
import { type Env, envValue } from '#domain/utils/env-value';

/**
 * The minimum mobile build this deployment serves, per platform (#2526).
 *
 * Optional, like `EVENT_CHECK_IN_TOKEN_SECRET`: unset means no minimum, so
 * every binary is supported and local dev, tests and CI need nothing. How to
 * set one, and what has to happen before a running API sees it:
 * `docs/internal/environment/ENV_REFERENCE.md` § API-Only Settings. The
 * format is `<version>[+<build>]` (`0.9.1`, or `0.9.0+14` to retire earlier
 * builds of one version); `validateClientPolicyEnv` refuses anything else at
 * boot, because a typo that parsed as "no minimum" would switch the gate off
 * without a sound.
 *
 * @public Exported for `scripts/ci/__tests__/client-version.test.mjs`, which
 * loads this file by path to pin the deploy check's copy of the rule, so no
 * import of it shows up to knip or tsc.
 */
export const MINIMUM_VERSION_ENV: Readonly<Record<ClientPlatform, string>> = {
  ios: 'MOBILE_MIN_VERSION_IOS',
  android: 'MOBILE_MIN_VERSION_ANDROID',
};

/**
 * Where the blocking update screen sends the member. In production an
 * override: the store app's own links (`installUrls` in `@repo/validation`'s
 * `native-app.ts`, the store listings) are the default. Staging sets both,
 * because Frapp Staging's TestFlight and Play tester links stay out of this
 * public repository (2026-12-07); unset there, the update screen has no button
 * and the automatic floor blocks nobody. The binary cannot learn a new link
 * any other way, which is why it is never baked into it.
 */
const UPDATE_URL_ENV: Readonly<Record<ClientPlatform, string>> = {
  ios: 'MOBILE_UPDATE_URL_IOS',
  android: 'MOBILE_UPDATE_URL_ANDROID',
};

export interface ClientPolicy {
  updateRequired: boolean;
  updateUrl: string | null;
}

/**
 * Literally `https://…`, and parseable. The prefix test is the one the app
 * applies (`apps/mobile/lib/client-policy.ts`): WHATWG URL parsing alone would
 * accept `https:host/path`, which the app then drops, leaving a blocked member
 * with no button.
 */
function isHttpsUrl(value: string): boolean {
  if (!/^https:\/\//i.test(value)) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Boot-time check for the four optional variables, called from
 * `validateEnv`. Returns one message per bad value, so a single deploy
 * attempt names everything that is wrong.
 */
export function validateClientPolicyEnv(env: Env): string[] {
  const problems: string[] = [];
  for (const platform of CLIENT_PLATFORMS) {
    const minName = MINIMUM_VERSION_ENV[platform];
    const minimum = envValue(env, minName);
    if (minimum !== undefined && parseVersionWithBuild(minimum) === null) {
      problems.push(
        `${minName} must be a version like 0.9.1 or 0.9.0+14, or unset for no minimum.`,
      );
    }
    const urlName = UPDATE_URL_ENV[platform];
    const url = envValue(env, urlName);
    if (url !== undefined && !isHttpsUrl(url)) {
      problems.push(
        `${urlName} must be an https:// URL, or unset for the app's own link (the store listing; none for Frapp Staging).`,
      );
    }
  }
  return problems;
}

/**
 * The policy for one request. Pure over `env` so the spec needs no process
 * state; the service reads `process.env` at call time. `app` is the one this
 * deployment serves (Frapp Staging talks only to staging), and its links are
 * the default update link.
 *
 * `floor` is Frapp Staging's automatic minimum for the caller's platform
 * (#6487, `StagingAppFloorService`), or null. It applies only when there is
 * a link to send the member to: unlike the hand-set minimum, nobody chose to
 * block that platform, and a blocking screen with no button is a dead end.
 *
 * Every doubt resolves to "supported": a missing or malformed header, an
 * unknown platform, an unset or (past boot, impossible) malformed minimum. A
 * wrong "update required" strands a member on a screen they cannot leave;
 * a wrong "supported" costs one more session on an old build.
 *
 * `movedTo` is the app a moved staging sends its members to (the store app),
 * or null; see `movedToProduction`.
 */
export function resolveClientPolicy(
  header: string | string[] | undefined,
  env: Env,
  app: NativeApp = PRODUCTION_NATIVE_APP,
  floor: VersionWithBuild | null = null,
  movedTo: NativeApp | null = null,
): ClientPolicy {
  const client = parseClientVersionHeader(header);
  if (!client) return { updateRequired: false, updateUrl: null };

  // A staging whose chapter moved to production (#7334) blocks every build of
  // the app it served, whatever its version, and sends the member to the app
  // the chapter moved to. A build that predates `moved` still reads this as
  // its own update screen, so even a phone that never took the over-the-air
  // update is sent to the real app.
  if (movedTo !== null) {
    const movedUrl = movedTo.installUrls[client.platform];
    if (movedUrl !== null) return { updateRequired: true, updateUrl: movedUrl };
  }

  const configuredUrl = envValue(env, UPDATE_URL_ENV[client.platform]);
  const updateUrl =
    configuredUrl !== undefined && isHttpsUrl(configuredUrl)
      ? configuredUrl
      : app.installUrls[client.platform];

  const rawMinimum = envValue(env, MINIMUM_VERSION_ENV[client.platform]);
  const minimum =
    rawMinimum === undefined ? null : parseVersionWithBuild(rawMinimum);

  // A block with nowhere to send the member would leave them on a screen with
  // no way out, so neither minimum blocks without a link (Frapp Staging with
  // its staging settings unset; the store app always has its listing).
  if (updateUrl === null) return { updateRequired: false, updateUrl: null };

  return {
    updateRequired:
      (minimum !== null && isBelowMinimum(client, minimum)) ||
      (floor !== null && isBelowMinimum(client, floor)),
    updateUrl,
  };
}

@Injectable()
export class ClientPolicyService {
  /**
   * `floor` is Frapp Staging's automatic minimum for the caller's platform,
   * from `StagingAppFloorService`; the store app passes none.
   */
  resolve(
    header: string | string[] | undefined,
    app: NativeApp = PRODUCTION_NATIVE_APP,
    floor: VersionWithBuild | null = null,
    movedTo: NativeApp | null = null,
  ): ClientPolicy {
    return resolveClientPolicy(header, process.env, app, floor, movedTo);
  }
}
