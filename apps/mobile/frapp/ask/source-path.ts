import { minutesOpening, type MeetingSummary } from "@repo/hooks";
import {
  askSourceOpenTarget,
  type AskSource,
  type AskSourcePage,
} from "@repo/validation";
import {
  LINK_ARRIVAL_PARAM,
  LINK_ARRIVAL_VALUE,
} from "@/lib/links/link-arrival";
import { minutesOpeningRoute } from "../resources/open-file";
import {
  CALENDAR_TASKS_PATH,
  PLACE_PATHS,
  TABS,
  channelPath,
} from "../shell/places";

/**
 * Where each live-data source opens in the new tree, or null for one whose
 * page the new tree hasn't built yet: today's screen opens it
 * (`lib/ask/source-route.ts`). Web's `frapp/ask/source-href.ts` names the
 * same places. Points and standings are Profile's and the Directory's
 * pieces of later stages; dues has no front end (#7928).
 */
const PAGES: Record<AskSourcePage, string | null> = {
  members: PLACE_PATHS.directory,
  events: TABS.calendar.path,
  points: null,
  standings: null,
  dues: null,
  tasks: CALENDAR_TASKS_PATH,
};

/**
 * Where a source opens in the new tree (3E5, #7366): a message in its
 * conversation, at the message, and a page its live data came from.
 * Minutes open where a tap on them opens anywhere in the new tree (3B12,
 * #7290; `minutesOpening`): posted on their meeting's screen, a draft in
 * the editor, found in `minutes` (the list `useMinutesMeetings` reads).
 * Minutes not in it yet open today's address marked as a link's arrival,
 * whose route hands them on once it reads them. A document or a backwork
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
      return channelPath(target.channel_id, target.message_id);
    case "page":
      return PAGES[target.page];
    case "meeting": {
      const opening = minutesOpening(
        target.meeting_id,
        minutes?.get(target.meeting_id),
      );
      // Not placed yet (the list still on its way, or failed): today's
      // address, marked as arriving by link, so its route reads the minutes
      // and hands them on as a link to them does (`useMinutesLinkHandoff`),
      // keeping today's screen only for minutes with nowhere else to open.
      if (opening.kind === "today") {
        const id = encodeURIComponent(target.meeting_id);
        return `/minutes-details?id=${id}&${LINK_ARRIVAL_PARAM}=${LINK_ARRIVAL_VALUE}`;
      }
      return minutesOpeningRoute(opening);
    }
    default:
      return null;
  }
}
