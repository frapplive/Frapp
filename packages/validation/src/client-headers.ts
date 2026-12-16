/**
 * Request headers both clients send on every call and the API reads. One
 * definition, so `@repo/api-sdk`, which sets them, and the API, which reads
 * them (`#domain/constants/time-zone-header`, `#domain/constants/client-version`),
 * can't name them differently. Lower-case, as Node exposes request headers.
 */

/**
 * The device's or browser's IANA zone. The API records it per member so a
 * push can name a time the way the member's phone would
 * (`TimeZoneSyncService`, `spec/behavior/notifications.md` § What a push says).
 */
export const TIME_ZONE_HEADER = "x-time-zone";

/**
 * The mobile binary's version, `<platform>/<version>[+<build>]` (#2526), or
 * the desktop shell's, `desktop-<platform>/<version>`, which the web app sends
 * inside it (#6611); the API's `#domain/constants/client-version` owns both
 * shapes and the minimum a deployment still serves a mobile build. That file keeps its own copy of this literal (the
 * deploy check loads it standalone) and its spec pins the copy to this one.
 */
export const CLIENT_VERSION_HEADER = "x-client-version";

/**
 * Which app the mobile binary is, by its application id: `live.frapp.mobile`
 * or `live.frapp.mobile.staging` (#6487). The two count build numbers
 * separately, and store-identity test builds (the `e2e` and `preview`
 * profiles) talk to staging too, so the staging API's automatic minimum,
 * which is in Frapp Staging's build numbers, applies only to Frapp Staging and
 * to binaries older than this header, which don't say.
 */
export const CLIENT_APP_HEADER = "x-client-app";

/**
 * The web app's build, the first characters of the commit it was built from
 * (`NEXT_PUBLIC_SENTRY_RELEASE`), so the API's speed recorder (#7512) can
 * tell which build of the dashboard is calling. The phone and the desktop
 * app say theirs in {@link CLIENT_VERSION_HEADER}.
 */
export const CLIENT_BUILD_HEADER = "x-client-build";

/**
 * Sent by a browser tab on every call, `1` while it is hidden and `0` while
 * it is seen, so the speed recorder (#7512) can show which clients keep
 * calling while nobody is looking at them (#7463's tab that read
 * `/v1/bootstrap` all night).
 */
export const CLIENT_HIDDEN_HEADER = "x-client-hidden";

/**
 * The phone's model, as the system names it ("iPhone 17", "Pixel 9"), sent
 * by the phone app so Signed-in devices can say which phone a session is
 * (#6564). A label only: the API cleans it and keeps it per Auth session. The
 * web names nothing here; the API reads its browser from the user agent.
 */
export const CLIENT_DEVICE_HEADER = "x-client-device";
