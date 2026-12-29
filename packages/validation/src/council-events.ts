/**
 * Council events (#8909; `spec/behavior/council-events.md`): what a council
 * asks each chapter to send, how check-in opens, and the two links. Shared by
 * the API, which holds the rules, and the web and phone forms.
 */

import { CHECK_IN_LINK_PATH, CHECK_IN_LINK_TOKEN_PARAM } from "./check-in-link";

/**
 * What a council asks of each chapter: nothing, a number of people, a percent
 * of its active members, or someone in each of these roles.
 */
export const COUNCIL_EVENT_NEEDS = [
  "anyone",
  "number",
  "percent",
  "roles",
] as const;
export type CouncilEventNeedKind = (typeof COUNCIL_EVENT_NEEDS)[number];

export interface CouncilEventNeed {
  need_kind: CouncilEventNeedKind;
  /** People for `number`, the percentage for `percent`, else null. */
  need_value: number | null;
  /** The roles for `roles`, else empty. */
  need_roles: string[];
}

export const COUNCIL_EVENT_NAME_MAX = 120;
export const COUNCIL_EVENT_LOCATION_MAX = 200;
export const COUNCIL_EVENT_DESCRIPTION_MAX = 2000;
export const COUNCIL_EVENT_NUMBER_MAX = 500;
export const COUNCIL_EVENT_ROLES_MAX = 12;
export const COUNCIL_EVENT_ROLE_MAX = 60;
export const COUNCIL_CHECK_IN_NAME_MAX = 80;
/** How many people one press adds to who's going. */
export const COUNCIL_EVENT_GOING_MAX = 200;

/** Offered before any is typed. The first four are officers every chapter has. */
export const COUNCIL_EVENT_ROLE_STARTS = [
  "President",
  "Vice president",
  "Treasurer",
  "Secretary",
  "Risk manager",
  "Social chair",
  "Recruitment chair",
  "Philanthropy chair",
  "Scholarship chair",
  "New member educator",
] as const;

export const COUNCIL_EVENT_REFUSAL = {
  notFound: "council_event.not_found",
  /** The end is not after the start. */
  times: "council_event.times",
  /** What each chapter sends isn't whole: no number, or no role. */
  need: "council_event.need",
  /** A chapter picked that isn't in the council. */
  chapters: "council_event.chapters",
  /** Someone picked who isn't in the chapter. */
  person: "council_event.person",
  /** A role the event doesn't ask for. */
  role: "council_event.role",
  /** A person on Frapp can't be taken off the sheet, only a typed name. */
  notTyped: "council_event.not_typed",
} as const;

export const COUNCIL_CHECK_IN_REFUSAL = {
  /** The code has changed since, or isn't one of ours. */
  code: "council_check_in.code",
  closed: "council_check_in.closed",
  /** Not one of the event's chapters. */
  chapter: "council_check_in.chapter",
  name: "council_check_in.name",
} as const;

/** Trimmed, single spaced, once each whatever the case, in the order given. */
export function councilEventRoles(roles: readonly string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const role of roles) {
    const label = role.trim().replace(/\s+/g, " ");
    const key = label.toLowerCase();
    if (!label || seen.has(key)) continue;
    seen.add(key);
    kept.push(label);
  }
  return kept;
}

/**
 * The need as it is stored, or null when it isn't whole. A value left over
 * from another kind is dropped, so switching kinds never saves two.
 */
export function councilEventNeed(
  need: CouncilEventNeed,
): CouncilEventNeed | null {
  const { need_kind: kind, need_value: value } = need;
  const whole = (max: number) =>
    value !== null && Number.isInteger(value) && value >= 1 && value <= max;
  switch (kind) {
    case "anyone":
      return { need_kind: kind, need_value: null, need_roles: [] };
    case "number":
      return whole(COUNCIL_EVENT_NUMBER_MAX)
        ? { need_kind: kind, need_value: value, need_roles: [] }
        : null;
    case "percent":
      return whole(100)
        ? { need_kind: kind, need_value: value, need_roles: [] }
        : null;
    case "roles": {
      const roles = councilEventRoles(need.need_roles);
      return roles.length > 0 && roles.length <= COUNCIL_EVENT_ROLES_MAX
        ? { need_kind: kind, need_value: null, need_roles: roles }
        : null;
    }
  }
}

/** Whether people can check in now. */
export function isCouncilCheckInOpen(
  event: { check_in_until: string | null },
  now: Date = new Date(),
): boolean {
  return (
    event.check_in_until !== null &&
    Date.parse(event.check_in_until) > now.getTime()
  );
}

/** Left open, check-in closes by itself this long after the event ends. */
const CHECK_IN_AFTER_END_MS = 3 * 60 * 60_000;

/** Until when check-in opened now stays open. */
export function councilCheckInUntil(endsAt: string, now: Date): string {
  const end = Math.max(Date.parse(endsAt), now.getTime());
  return new Date(end + CHECK_IN_AFTER_END_MS).toISOString();
}

/** The start of the semester a moment is in: January 1 or August 1. */
export function councilSemesterStart(now: Date): string {
  const start = now.getUTCMonth() < 7 ? 0 : 7;
  return new Date(Date.UTC(now.getUTCFullYear(), start, 1)).toISOString();
}

/** Where the slide's link opens: the big screen. The app doesn't claim it. */
export const COUNCIL_SCREEN_PATH = "/event-code";

/** The link a council puts on a slide. It stays the same for the event. */
export function councilScreenUrl(origin: string, screenKey: string): string {
  return `${origin.trim().replace(/\/+$/, "")}${COUNCIL_SCREEN_PATH}/${encodeURIComponent(screenKey)}`;
}

/** The key in that link, which reads the code on the screen now. */
export function councilScreenKey(url: string): string | null {
  const [, key] = url.split(`${COUNCIL_SCREEN_PATH}/`);
  return key ? decodeURIComponent(key) : null;
}

/** Names a council's event on the shared check-in path. */
export const COUNCIL_CHECK_IN_PARAM = "council";

/**
 * What the code on the screen holds. The path is `/check-in`, the one the
 * installed app already opens.
 */
export function councilCheckInUrl(
  origin: string,
  eventId: string,
  token: string,
): string {
  return (
    `${origin.trim().replace(/\/+$/, "")}${CHECK_IN_LINK_PATH}` +
    `?${COUNCIL_CHECK_IN_PARAM}=${encodeURIComponent(eventId)}` +
    `&${CHECK_IN_LINK_TOKEN_PARAM}=${encodeURIComponent(token)}`
  );
}

/** The event and token a scanned link names, or null for any other. */
export function councilCheckInTarget(
  event: string | string[] | null | undefined,
  token: string | string[] | null | undefined,
): { eventId: string; token: string } | null {
  const first = (value: typeof event) =>
    (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  const eventId = first(event);
  const code = first(token);
  return eventId && code ? { eventId, token: code } : null;
}
