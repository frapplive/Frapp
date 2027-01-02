/**
 * Which notifications a screen shows the subject of, as web's
 * `frapp/shell/seen-screens.ts` says it for a page.
 *
 * Opening the screen a notification points at reads it
 * (`spec/behavior/notifications.md` § The in-app list): a place reads every
 * row for the screens it lists, and one thing's screen the rows about it
 * alone. This is the inverse of where a tap lands: `targets.ts`' `ROUTES` names an old
 * route and `frapp/flip-map.ts`' `arrivalOf` the screen it opens now, so the
 * keys here are those screens' routes, and the spec walks every screen through
 * both. Chat is absent on purpose: a
 * chat row is read by reading its channel, which the API does on
 * `POST /v1/channels/{id}/read`. `chat_reports` has no
 * screen here, so its row is read by tapping it, or by opening the queue on
 * web. School and council is a page of Settings, which shares one pathname, so
 * it reads its own rows (`frapp/shell/read-notices.tsx`), as the list of who
 * asked to join a council does over the Directory's members (#9332).
 */
import type { NoticesShown } from "@repo/hooks";
import type { NoticeSubject } from "@repo/hooks/notification-rows";
import { COUNCIL_NOTICE_SCREENS } from "@repo/validation";
import {
  BID_VOTE_PARAM,
  EVENT_ID_PARAM,
  MINUTES_ID_PARAM,
  PLACE_PATHS,
  POSTING_ID_PARAM,
  PROSPECT_PARAM,
  SHELL_PATHS,
  SUGGESTION_ID_PARAM,
  TABS,
  TASK_ID_PARAM,
} from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

const SCREENS_BY_PATHNAME: Record<string, readonly string[]> = {
  // Calendar shows the chapter's events and, on their days, its tasks.
  [PLACE_PATHS.calendar]: ["events", "tasks"],
  // Tasks also lists the suggested ones (#7460), and is where the weekly
  // recap push (#4985) lands.
  [SHELL_PATHS.tasks]: ["tasks", "activity", "ai_suggestions"],
  // Points and service hours are the Profile tab's (3D7, #7439).
  [TABS.profile.path]: ["points", "service"],
  [PLACE_PATHS.directory]: ["members"],
  // Recruitment follow-ups and stale alerts (#5934).
  [PLACE_PATHS.recruitment]: ["rush"],
  // What Frapp answered or built (#8869), on the board it is on.
  [SHELL_PATHS.suggestions]: ["suggestions"],
  // The chapters asking to join, or answering the council (#8916).
  [SHELL_PATHS.councilChapters]: [COUNCIL_NOTICE_SCREENS.council],
};

/** The screens of one thing, and the param that names which. */
const SUBJECT_BY_PATHNAME: Record<
  string,
  { to: NoticeSubject["to"]; param: string }
> = {
  [SHELL_PATHS.event]: { to: "event", param: EVENT_ID_PARAM },
  [SHELL_PATHS.task]: { to: "task", param: TASK_ID_PARAM },
  [SHELL_PATHS.posting]: { to: "posting", param: POSTING_ID_PARAM },
  // Minutes read, and a draft where it is written: the tasks suggested from
  // them too (#7811).
  [SHELL_PATHS.meeting]: { to: "minutes", param: MINUTES_ID_PARAM },
  [SHELL_PATHS.minutes]: { to: "minutes", param: MINUTES_ID_PARAM },
  [SHELL_PATHS.prospect]: { to: "prospect", param: PROSPECT_PARAM },
  // A vote on bids (#7674), read by its own page alone.
  [SHELL_PATHS.bidVote]: { to: "bid-vote", param: BID_VOTE_PARAM },
  [SHELL_PATHS.suggestion]: { to: "suggestion", param: SUGGESTION_ID_PARAM },
};

const NONE: readonly string[] = [];

/** What the screen at `pathname` shows, for the notices about it to be read. */
export function noticesShownOn(
  pathname: string | null | undefined,
  params: Readonly<Record<string, string | string[] | undefined>> = {},
): NoticesShown {
  if (!pathname) return NONE;
  const subject = SUBJECT_BY_PATHNAME[pathname];
  const id = subject && firstParam(params[subject.param]);
  if (id) return { to: subject.to, id };
  return SCREENS_BY_PATHNAME[pathname] ?? NONE;
}
