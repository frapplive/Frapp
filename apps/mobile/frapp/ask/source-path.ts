import { minutesOpening, type MeetingSummary } from "@repo/hooks";
import {
  askSourceOpenTarget,
  type AskSource,
  type AskSourcePage,
} from "@repo/validation";
import {
  minutesArrivalRoute,
  minutesOpeningRoute,
} from "../resources/open-file";
import {
  SHELL_PATHS,
  PLACE_PATHS,
  TABS,
  channelPath,
  profilePath,
  threadPath,
} from "../shell/places";

/**
 * Where each live-data source opens, or null for one with no page: dues has
 * no front end (#7928). Web's `frapp/ask/source-href.ts` names the same
 * places. Points are your Profile's Points (3D7, #7439), standings the
 * Directory, as the flip map opens today's `/points` and `/directory`.
 */
const PAGES: Record<AskSourcePage, string | null> = {
  members: PLACE_PATHS.directory,
  events: TABS.calendar.path,
  points: profilePath("points"),
  standings: PLACE_PATHS.directory,
  dues: null,
  tasks: SHELL_PATHS.tasks,
};

/**
 * Where a source opens in the new tree (3E5, #7366): a message in its
 * conversation or its thread, at the message, and a page its live data came from.
 * Minutes open where a tap on them opens anywhere in the new tree (3B12,
 * #7290; `minutesOpening`): posted on their meeting's screen, a draft in
 * the editor, found in `minutes` (the list `useMinutesMeetings` reads).
 * Minutes not in it yet open on their own screen, which reads them and
 * hands them on (`minutesArrivalRoute`). A document or a backwork
 * file (which fetch their link instead) answers null here, and
 * `useAskSourceOpener` does the rest.
 */
export function askSourcePath(
  source: AskSource,
  minutes?: ReadonlyMap<string, Pick<MeetingSummary, "event_id" | "status">>,
): string | null {
  const target = askSourceOpenTarget(source);
  if (!target) return null;
  switch (target.type) {
    case "message":
      return target.thread_root_id
        ? threadPath(
            target.channel_id,
            target.thread_root_id,
            target.message_id,
          )
        : channelPath(target.channel_id, target.message_id);
    case "page":
      return PAGES[target.page];
    case "meeting": {
      const opening = minutesOpening(
        target.meeting_id,
        minutes?.get(target.meeting_id),
      );
      // Not placed yet (the list still on its way, or failed).
      if (opening.kind === "today") {
        return minutesArrivalRoute(target.meeting_id);
      }
      return minutesOpeningRoute(opening);
    }
    default:
      return null;
  }
}
