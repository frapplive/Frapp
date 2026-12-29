/**
 * Which notifications a screen shows the subject of.
 *
 * Opening the screen a notification points at reads it
 * (`spec/behavior/notifications.md` § How an in-app row is marked read). This
 * is the inverse of where a tap lands: `targets.ts`' `ROUTES` names an old
 * route and `frapp/flip-map.ts`' `arrivalOf` the screen it opens now, so the
 * keys here are those screens' routes, and the spec walks every screen through
 * both. Chat is absent on purpose: a
 * chat row is read by reading its channel, which the API does on
 * `POST /v1/channels/{id}/read`. `chat_reports` has no
 * screen here, so its row is read by tapping it, or by opening the queue on
 * web. School and council is a page of Settings, which shares one pathname, so
 * it reads its own rows (`frapp/shell/read-notices.tsx`), as the Directory's
 * Invited list does for an ask to join a council (#9332).
 */
import { COUNCIL_NOTICE_SCREENS } from "@repo/validation";
import { PLACE_PATHS, SHELL_PATHS, TABS } from "@/frapp/shell/places";

const SCREENS_BY_PATHNAME: Record<string, readonly string[]> = {
  // Calendar shows the chapter's events and, on their days, its tasks.
  [PLACE_PATHS.calendar]: ["events", "tasks"],
  // Tasks also lists the suggested ones (#7460), and is where the weekly
  // recap push (#4985) lands.
  [SHELL_PATHS.tasks]: ["tasks", "activity", "ai_suggestions"],
  [SHELL_PATHS.event]: ["events"],
  [SHELL_PATHS.task]: ["tasks"],
  // Points and service hours are the Profile tab's (3D7, #7439).
  [TABS.profile.path]: ["points", "service"],
  [PLACE_PATHS.directory]: ["members"],
  // The suggestions push opens the minutes its tasks came from (#7811).
  [SHELL_PATHS.meeting]: ["ai_suggestions"],
  [SHELL_PATHS.minutes]: ["ai_suggestions"],
  // Recruitment follow-ups and stale alerts (#5934).
  [PLACE_PATHS.recruitment]: ["rush"],
  [SHELL_PATHS.prospect]: ["rush"],
  // A vote on bids (#7674), read by its own page alone.
  [SHELL_PATHS.bidVote]: ["bid_vote"],
  // What Frapp answered or built (#8869), on its own screen and the board's.
  [SHELL_PATHS.suggestions]: ["suggestions"],
  [SHELL_PATHS.suggestion]: ["suggestions"],
  // The chapters asking to join, or answering the council (#8916).
  [SHELL_PATHS.councilChapters]: [COUNCIL_NOTICE_SCREENS.council],
};

const NONE: readonly string[] = [];

/** The `data.target.screen` values whose subject `pathname` shows. */
export function notificationScreensForPathname(
  pathname: string | null | undefined,
): readonly string[] {
  if (!pathname) return NONE;
  return SCREENS_BY_PATHNAME[pathname] ?? NONE;
}
