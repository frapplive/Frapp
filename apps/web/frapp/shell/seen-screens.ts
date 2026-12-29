/**
 * Which notifications a page shows the subject of, read by the shell on
 * every page (`ShellLive`).
 *
 * A notification row names where it points in `data.target.screen`
 * (`spec/behavior/notifications.md` § Deep Linking). Opening the page that
 * screen maps to reads those rows (§ The in-app list), so
 * this is the inverse of the bell's `openEntry`: page → screens. Chat is
 * absent on purpose: a chat row is read by reading its channel, which the API
 * does on `POST /v1/channels/{id}/read`. Billing is absent too: since #3827
 * it is a tab of Chapter settings, and a pathname can't tell Plan and
 * billing from Roles, so
 * mapping `/settings` would mark a lapse alert read on a visit to Roles. A
 * billing row is read when it is opened. The report queue lives
 * inside Chapter settings too (#3837), as does School and council (#8916), so
 * each marks its own rows read while it is open (`read-notices.tsx`). So does
 * the list of who asked to join a council, once it has loaded over the
 * Directory's members: its notice points at `members` too, and the API never
 * reads one for a visit to the Directory (#9332).
 */
import {
  COUNCIL_NOTICE_SCREENS,
  MINUTES_LINK_PATH_PREFIX,
  SUGGESTIONS_PATH,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { PAGE_PATHS, PLACE_PATHS } from "./pages";

const SCREENS_BY_ROUTE: readonly (readonly [string, readonly string[]])[] = [
  // Calendar: the chapter's events, and on its Tasks page (the same address)
  // every task, the reviews and requests for more time waiting on the
  // member, the suggested tasks (#7460) and the weekly recap (#4985), which
  // the old Activity page held before the flip (#6460).
  [PLACE_PATHS.calendar, ["events", "tasks", "activity", "ai_suggestions"]],
  // Suggested tasks are reviewed under the minutes they came from too,
  // where the notice for them opens (#7811).
  [MINUTES_LINK_PATH_PREFIX.slice(0, -1), ["ai_suggestions"]],
  // A member's own points and service hours are read on their Profile, whose
  // tabs show what those rows are about (3D7, #7439).
  [PAGE_PATHS.profile, ["points", "service"]],
  [PLACE_PATHS.directory, ["members"]],
  // Recruitment follow-ups and stale alerts (#5934) open on the pipeline.
  [PLACE_PATHS.recruitment, ["rush"]],
  // What Frapp answered or built (#8869), on the board it is on.
  [SUGGESTIONS_PATH, ["suggestions"]],
  // The chapters asking to join, or answering the council (#8916).
  [PAGE_PATHS.chapters, [COUNCIL_NOTICE_SCREENS.council]],
];

/** A vote on bids stands in Recruitment's place, so it reads its own alone. */
const BID_VOTE: readonly string[] = ["bid_vote"];
const NONE: readonly string[] = [];

/** The `data.target.screen` values whose subject the page at an address shows. */
export function notificationScreensAt(
  pathname: string | null,
  params: Pick<URLSearchParams, "has">,
): readonly string[] {
  if (!pathname) return NONE;
  if (
    pathname === PLACE_PATHS.recruitment &&
    params.has(WEB_ADDRESS_PARAMS.rush.vote)
  ) {
    return BID_VOTE;
  }
  for (const [route, screens] of SCREENS_BY_ROUTE) {
    if (pathname === route || pathname.startsWith(`${route}/`)) return screens;
  }
  return NONE;
}
