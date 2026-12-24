import {
  APP_LINK_PATHS,
  PRODUCTION_NATIVE_APP,
  STAGING_NATIVE_APP,
  type NativeApp,
} from "@repo/validation";

/**
 * The two files that let a Frapp link open the app: an invite (#4002), a
 * check-in code, and every dashboard page the app has a screen for (#6050,
 * `APP_LINK_PATHS`).
 *
 * iOS opens `app.frapp.live/join?…` in the app only when this origin serves
 * `/.well-known/apple-app-site-association` naming `<Team ID>.live.frapp.mobile`
 * and the binary carries `applinks:app.frapp.live`. Android opens it when this
 * origin serves `/.well-known/assetlinks.json` with the SHA-256 of the key that
 * signs the installed app and the binary's intent filter is `autoVerify`. Both
 * halves are needed. The binary's half is `apps/mobile/app.json`; which builds
 * carry it, and whether production serves these files yet, is in
 * `spec/behavior/onboarding.md` (the rule on an invite link opened on a phone).
 *
 * The identifiers come from the environment, not the repo, which records
 * neither: `eas.json` names no `appleTeamId`, and the Play app-signing
 * fingerprint lives in Play Console (`ENV_REFERENCE.md` says where to find
 * each). Neither is a secret: both files are public by design. Unset, the route
 * answers 404, which is what the origin answered before these routes existed,
 * so staging and local need nothing.
 *
 * Both are `NEXT_PUBLIC_*` names because both values are public, and because
 * a deployment's runtime environment carries no app config: Next inlines
 * `NEXT_PUBLIC_*` at build (`scripts/ci/lib/vercel-build-env.mjs` lists both
 * as optional), so a changed value needs a web deploy. Each route is
 * prerendered (`dynamic = "force-static"`), so serving it runs no function.
 *
 * Each origin names its own environment's app (2026-11-17,
 * `nativeAppForOrigin`): `app.frapp.live` the store app, the staging origin
 * the Frapp Staging app, which claims `applinks:app.staging.frapp.live`
 * (`apps/mobile/app.config.js`). So a staging check-in code scanned with the
 * phone's camera opens the staging app, never the store app or the browser.
 * The routes are still prerendered: a deployment serves one origin, and
 * `VERCEL_ENV` says which ({@link deploymentNativeApp}).
 */

/**
 * The app this deployment's origin belongs to: the store app only on a Vercel
 * production deployment, which serves `app.frapp.live` alone
 * (`assert-production-public-env.js` fences its public values to that
 * origin); the staging app on every other deployment.
 */
export function deploymentNativeApp(
  vercelEnv: string | undefined = process.env.VERCEL_ENV,
): NativeApp {
  return vercelEnv === "production"
    ? PRODUCTION_NATIVE_APP
    : STAGING_NATIVE_APP;
}

/** What a claimed path is for, as the file says it to a reader. */
const APP_LINK_COMMENTS: Readonly<Record<string, string>> = {
  "/join": "An invite link opens the app's join step (#4002)",
  "/check-in": "The check-in code a phone camera reads opens check-in",
};
const DASHBOARD_PAGE_COMMENT = "This page opens on its own screen in the app";

/**
 * The parameter every Google Calendar sign-in comes back with, on whichever
 * page the API's `GOOGLE_CALENDAR_WEB_RETURNS` names. The web asks for Linked
 * apps, which the app doesn't claim, but the API still offers `/events`, which
 * it does. The return holds a one-time code only the browser that asked for it
 * can spend, and iOS hands a claimed address to the app even when another site
 * redirects to it, so a return stays in the browser wherever it lands.
 */
export const GOOGLE_CALENDAR_RETURN_MARK = "gcal";

/** An Apple Team ID: ten uppercase letters and digits. */
function validTeamId(raw: string | undefined): string | null {
  const value = raw?.trim();
  return value && /^[A-Z0-9]{10}$/.test(value) ? value : null;
}

/**
 * The signing certificate fingerprints, comma-separated: Play's app-signing key
 * (every install from Play, internal testing included), and the upload key
 * when an EAS preview APK installed outside Play should open links too.
 * Normalised to the colon-separated uppercase form Google matches on; a value
 * that isn't 32 bytes of hex is dropped rather than published.
 */
function validFingerprints(raw: string | undefined): string[] {
  if (!raw) return [];
  const fingerprints: string[] = [];
  for (const part of raw.split(",")) {
    const hex = part.trim().replace(/:/g, "").toUpperCase();
    if (!/^[0-9A-F]{64}$/.test(hex)) continue;
    const formatted = hex.match(/.{2}/g)!.join(":");
    if (!fingerprints.includes(formatted)) fingerprints.push(formatted);
  }
  return fingerprints;
}

/**
 * `apple-app-site-association`, or null when the Team ID isn't set.
 *
 * `components` is the iOS 13+ form (the app's floor is far above it), read in
 * order, first match wins, so what stays in the browser comes first. Each path
 * is matched exactly, with any query, so `/join?token=…` opens the app and
 * `/joined` or `/join/x` would not.
 */
export function appleAppSiteAssociation(
  appleTeamId: string | undefined,
  app: NativeApp = PRODUCTION_NATIVE_APP,
): object | null {
  const teamId = validTeamId(appleTeamId);
  if (!teamId) return null;
  return {
    applinks: {
      details: [
        {
          appIDs: [`${teamId}.${app.id}`],
          components: [
            {
              "/": "*",
              "?": { [GOOGLE_CALENDAR_RETURN_MARK]: "?*" },
              exclude: true,
              comment:
                "A Google Calendar sign-in finishes in the browser it started in",
            },
            ...APP_LINK_PATHS.map((path) => ({
              "/": path,
              comment: APP_LINK_COMMENTS[path] ?? DASHBOARD_PAGE_COMMENT,
            })),
          ],
        },
      ],
    },
  };
}

/** `assetlinks.json`, or null when no valid fingerprint is set. */
export function androidAssetLinks(
  certSha256: string | undefined,
  app: NativeApp = PRODUCTION_NATIVE_APP,
): object[] | null {
  const fingerprints = validFingerprints(certSha256);
  if (fingerprints.length === 0) return null;
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: app.id,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}

/**
 * The response both routes send. JSON with no redirect, which both platforms
 * require; Apple's CDN fetches the file without an extension, so the content
 * type is set explicitly. An hour of caching keeps a fixed value from taking
 * a day to reach a re-verifying device.
 */
export function appLinksResponse(body: unknown): Response {
  if (body === null) {
    return new Response("Not Found", { status: 404 });
  }
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
