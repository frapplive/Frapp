/**
 * The check-in QR is a link (2026-11-13).
 *
 * It used to carry `frapp-checkin:v1:<event>:<token>`, which only Frapp's own
 * scanner could read, so a member had to open the app, find the event and tap
 * Scan before pointing anything at the screen. Now the code is an ordinary
 * `https://app.frapp.live/check-in?event=…&t=…` link, the way Venmo and Cash App
 * codes are, which the phone's own camera reads.
 *
 * The API mints it (`apps/api/src/domain/utils/check-in-token.ts`). The app
 * opens the event it names and leaves the token unread: an organizer marks who
 * came, and no member checks in with a code (Paul, 2026-11-30).
 */

/** The path the app claims (`APP_LINK_PATHS`). */
export const CHECK_IN_LINK_PATH = "/check-in";

/** The search parameters the link carries. Short: they go into a QR code. */
export const CHECK_IN_LINK_EVENT_PARAM = "event";
export const CHECK_IN_LINK_TOKEN_PARAM = "t";

/**
 * The link a host screen shows, on the dashboard origin the API is configured
 * with (`APP_URL`).
 *
 * Both values are URL-safe already (a uuid and a base64url signature), but
 * encoded anyway so a future token format cannot break the link.
 */
export function checkInLinkUrl(
  origin: string,
  eventId: string,
  token: string,
): string {
  const base = origin.trim().replace(/\/+$/, "");
  return (
    `${base}${CHECK_IN_LINK_PATH}` +
    `?${CHECK_IN_LINK_EVENT_PARAM}=${encodeURIComponent(eventId)}` +
    `&${CHECK_IN_LINK_TOKEN_PARAM}=${encodeURIComponent(token)}`
  );
}
