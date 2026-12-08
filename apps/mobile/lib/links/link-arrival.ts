import type { NotificationTarget } from "@/lib/notifications/targets";

/**
 * Old event and check-in links land on the new event page once the account's
 * preview switch has answered on (#7412; `spec/behavior/events.md`
 * § Event page). The marks here are plain functions, so `+native-intent`
 * reads them without React; the hand-off itself is `link-handoff.ts`.
 *
 * Only an arrival from outside the app hands off: a link the system opened
 * the app with (`app/+native-intent.tsx`), a tapped push
 * (`lib/notifications/use-push-runtime.ts`) and a check-in link kept across
 * sign-in (`app/(auth)/_layout.tsx`). Each adds {@link LINK_ARRIVAL_PARAM},
 * and today's own pushes (Calendar, Activity, a chat card, the in-app
 * notification list) never carry it, so an officer in today's app keeps
 * today's editor and Host check-in.
 */
export const LINK_ARRIVAL_PARAM = "from";
export const LINK_ARRIVAL_VALUE = "link";

/**
 * Today's routes an arrival from outside can hand off. `lib/routes.spec.ts`
 * doesn't read an array, so `link-arrival.spec.ts` checks each against the
 * route files.
 */
export const HANDED_OFF_PATHNAMES: readonly string[] = [
  "/check-in",
  "/event-details",
];

/** The routes' last segments, as a link's path or host names them. */
const HANDED_OFF_NAMES = HANDED_OFF_PATHNAMES.map((path) => path.slice(1));

/**
 * The route a system path names, whatever form it came in: a phone path
 * (`/event-details?id=…`), an https dashboard link
 * (`https://app.frapp.live/check-in?…`), the app's scheme
 * (`frapp://check-in?…`, where the route sits in the host's place) or
 * Expo Go's (`exp://host/--/check-in?…`).
 */
function routeNameOf(base: string): string | null {
  const withoutScheme = base.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  const last = withoutScheme.replace(/\/+$/, "").split("/").pop() ?? "";
  return HANDED_OFF_NAMES.includes(last) ? last : null;
}

/**
 * `path` with the link mark added when it names a route that can hand off,
 * otherwise unchanged. Never throws: `+native-intent` runs it on every
 * incoming URL.
 */
export function markLinkArrival(path: string): string {
  const hashAt = path.indexOf("#");
  const beforeHash = hashAt === -1 ? path : path.slice(0, hashAt);
  const hash = hashAt === -1 ? "" : path.slice(hashAt);
  const queryAt = beforeHash.indexOf("?");
  const base = queryAt === -1 ? beforeHash : beforeHash.slice(0, queryAt);
  const query = queryAt === -1 ? "" : beforeHash.slice(queryAt + 1);
  if (!routeNameOf(base)) return path;
  const params = new URLSearchParams(query);
  if (params.get(LINK_ARRIVAL_PARAM) === LINK_ARRIVAL_VALUE) return path;
  const mark = `${LINK_ARRIVAL_PARAM}=${LINK_ARRIVAL_VALUE}`;
  return `${base}?${query ? `${query}&` : ""}${mark}${hash}`;
}

/** A tapped push's target with the link mark, when its route can hand off. */
export function markTargetArrival(
  target: NotificationTarget,
): NotificationTarget {
  if (!HANDED_OFF_PATHNAMES.includes(target.pathname)) return target;
  return {
    ...target,
    params: { ...target.params, [LINK_ARRIVAL_PARAM]: LINK_ARRIVAL_VALUE },
  };
}

/** Whether a screen's params say it was opened from outside the app. */
export function arrivedByLink(raw: string | string[] | undefined): boolean {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === LINK_ARRIVAL_VALUE;
}

/**
 * What a legacy screen does with an arrival:
 * - `show`: today's screen (not from a link, the switch is off, or its read
 *   failed after the client's retries);
 * - `hold`: draw nothing and send nothing, while the switch is unread;
 * - `handoff`: the switch answered on, so the new page takes its place.
 */
export type LinkHandoffState = "show" | "hold" | "handoff";

export function linkHandoffState(
  byLink: boolean,
  preview: { isPending: boolean; data?: { on?: boolean } | undefined },
): LinkHandoffState {
  if (!byLink) return "show";
  if (preview.data?.on === true) return "handoff";
  if (preview.data === undefined && preview.isPending) return "hold";
  return "show";
}
