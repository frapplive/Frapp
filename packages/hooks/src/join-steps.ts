/**
 * The join flow's steps after the invite (Cutover 4.2, #6560; the "Jordan
 * joining" lane of `O-Paths`), pure so web's `apps/web/frapp/onboarding/join/`
 * and the phone's `apps/mobile/frapp/onboarding/join/` walk the same steps
 * and finish onboarding at the same place.
 *
 * 1. The invite, where signing in joins (`joinInviteFrom` says which case).
 * 2. Your room: real first and last name, photo and class. A member who
 *    joined before it asked for the real name walks this step alone, once
 *    (`nameOnly`, #8209).
 * 3. Notifications, on the phone only: each phone asks for itself, and the
 *    web's welcome has never had the step.
 * 4. The front door, once per person (`useFrontDoorPending`): never on a
 *    new phone or in a second chapter.
 * 5. The chapter's channel, where "<name> moved in" sits in a room tile.
 *
 * `has_completed_onboarding` is written on leaving the last question, so a
 * member who stops halfway is asked again (#5815): Notifications on the
 * phone, Your room on the web. The front door is no question and never
 * finishes anything.
 */

import { calendarDayKey, dayDividerLabel } from "@repo/chat-core/grouping";
import { firstNameOf } from "@repo/validation";

export type JoinStep =
  "invite" | "your-room" | "notifications" | "front-door" | "chapter";

export type JoinPlatform = "web" | "phone";

/** The steps this person walks, in order. */
export function joinStepsFor({
  platform,
  frontDoorPending,
  nameOnly = false,
}: {
  platform: JoinPlatform;
  /** `useFrontDoorPending`: false once they've walked through on any device. */
  frontDoorPending: boolean;
  /**
   * A member already set up who owes only their real name (the gate's
   * `real-name`, #8209): Your room alone, then back to the chapter.
   */
  nameOnly?: boolean;
}): JoinStep[] {
  if (nameOnly) return ["your-room", "chapter"];
  return [
    "invite",
    "your-room",
    ...(platform === "phone" ? (["notifications"] as const) : []),
    ...(frontDoorPending ? (["front-door"] as const) : []),
    "chapter",
  ];
}

/**
 * The address param the gate's `real-name` answer adds to `/welcome`
 * (`/welcome?only=name`) on both apps, so the steps are Your room alone.
 */
export const NAME_ONLY_PARAM = "only";
export const NAME_ONLY_VALUE = "name";

/** Whether `/welcome`'s `only` param asks for the name alone. */
export function isNameOnlyVisit(
  only: string | readonly string[] | null | undefined,
): boolean {
  return (Array.isArray(only) ? only[0] : only) === NAME_ONLY_VALUE;
}

/** The step after `step`, or "chapter" once there is none. */
export function nextJoinStep(
  steps: readonly JoinStep[],
  step: JoinStep,
): JoinStep {
  const index = steps.indexOf(step);
  return index < 0 ? "chapter" : (steps[index + 1] ?? "chapter");
}

/**
 * Whether leaving `step` marks onboarding done: the last question asked. A
 * name-only visit (no "invite" step) finishes nothing: that member was
 * already set up.
 */
export function finishesOnboarding(
  steps: readonly JoinStep[],
  step: JoinStep,
): boolean {
  if (!steps.includes("invite")) return false;
  const questions = steps.filter(
    (each) => each === "your-room" || each === "notifications",
  );
  return questions[questions.length - 1] === step;
}

/**
 * "Jordan" from "Jordan Reyes": how the flow speaks to the person. The same
 * function as `firstNameOf` in `@repo/validation`, kept under the join
 * flow's name for its callers.
 */
export const joinFirstName = firstNameOf;

/**
 * "Text Marcus" on a dead link (`N-InviteStates`): Messages opens with the
 * ask already typed. The card carries no phone number, so the person picks
 * Marcus; `sms:?&body=` is the form both iOS and Android read.
 */
export function askForLinkHref(text: string): string {
  return `sms:?&body=${encodeURIComponent(text)}`;
}

/** How long a "moved in" tile stays in the chapter's channel. */
export const MOVED_IN_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

/** A member who moved in, as the chapter's channel draws them. */
export type MovedIn = {
  id: string;
  name: string;
  at: string;
  photo: string | null;
};

/**
 * The members who moved in over the last `MOVED_IN_DAYS`, oldest first, from
 * the house's read (`GET /v1/house`'s `joined_at`). The tile is drawn in the
 * channel, never stored: no message row is written for it.
 */
export function movedInArrivals(
  members: readonly {
    id: string;
    display_name?: string | null;
    avatar_url?: string | null;
    joined_at?: string | null;
  }[],
  options: { now?: Date; days?: number } = {},
): MovedIn[] {
  const now = (options.now ?? new Date()).getTime();
  const days = options.days ?? MOVED_IN_DAYS;
  return members
    .flatMap((member) => {
      const name = member.display_name?.trim();
      const at = member.joined_at ? Date.parse(member.joined_at) : NaN;
      if (!name || !Number.isFinite(at)) return [];
      if (at > now || now - at > days * DAY_MS) return [];
      return [
        {
          id: member.id,
          name,
          at: member.joined_at as string,
          photo: member.avatar_url ?? null,
        },
      ];
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/**
 * Where each tile sits among a conversation's rows (oldest first): before
 * the first row sent after the member moved in, or after the last row
 * (`rows.length`). A tile older than the loaded window is left out while
 * older history may still hold its place, so it never lands at the top of
 * a page it doesn't belong on.
 */
export function placeMovedIn(
  rowTimes: readonly string[],
  arrivals: readonly MovedIn[],
  options: { hasOlder?: boolean } = {},
): Map<number, MovedIn[]> {
  const placed = new Map<number, MovedIn[]>();
  const times = rowTimes.map((time) => Date.parse(time));
  for (const arrival of arrivals) {
    const at = Date.parse(arrival.at);
    if (options.hasOlder && times.length > 0 && at < times[0]!) continue;
    let index = times.findIndex((time) => time > at);
    if (index < 0) index = times.length;
    placed.set(index, [...(placed.get(index) ?? []), arrival]);
  }
  return placed;
}

/**
 * Where the tiles placed before one row (or after the last) sit among the
 * day lines: each tile goes under its own day, with a day line over the
 * first tile of a day the row above didn't carry, and the row below skips
 * its own day line when a tile already drew it. `prevAt` is the row above
 * (none at the top of the history), `rowAt` the row below (none after the
 * last). Placement is by the oldest-first index (`placeMovedIn`).
 */
export function arrivalDays(
  arrivals: readonly MovedIn[],
  prevAt: string | undefined,
  rowAt: string | undefined,
): {
  tiles: { arrival: MovedIn; dayLine: string | null }[];
  rowDayDrawn: boolean;
} {
  const above = prevAt === undefined ? null : calendarDayKey(prevAt);
  let day = above;
  const tiles = [...arrivals]
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .map((arrival) => {
      const own = calendarDayKey(arrival.at);
      const dayLine =
        own !== null && own !== day ? dayDividerLabel(arrival.at) : null;
      if (own !== null) day = own;
      return { arrival, dayLine };
    });
  const rowDayDrawn =
    rowAt !== undefined && day !== above && calendarDayKey(rowAt) === day;
  return { tiles, rowDayDrawn };
}
