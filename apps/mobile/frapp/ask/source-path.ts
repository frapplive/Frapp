import { minutesOpening, type MeetingSummary } from "@repo/hooks";
import {
  askSourceOpenTarget,
  type AskSource,
  type AskSourcePage,
} from "@repo/validation";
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
 * pieces of later stages; dues is off for the beta.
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
 * Minutes not in it, and a document or a backwork file (which fetch their
 * link instead), answer null here, and `useAskSourceOpener` does the rest:
 * today's minutes screen for minutes it can't place.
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
      return opening.kind === "today" ? null : minutesOpeningRoute(opening);
    }
    default:
      return null;
  }
}
