import {
  minutesOpening,
  minutesOpeningWebHref,
  type MeetingSummary,
} from "@repo/hooks";
import {
  askSourceOpenTarget,
  frappLinkWebHref,
  type AskSource,
  type AskSourcePage,
} from "@repo/validation";
import { chatDeepLink } from "@/lib/chat/chat-links";
import {
  POINTS_STANDINGS_HREF,
  standingHref,
} from "@/lib/standing/standing-doors";
import { PLACE_PATHS } from "../shell/pages";

/**
 * Where each live-data source opens in the new app. Dues has no page: its
 * front end is gone until dues is built (Paul, 2026-12-14, #7928), so a dues
 * source is plain text (`askSourceOpenTarget` says so for both apps). A member's
 * tasks are Calendar's Tasks.
 */
const PAGE_PATHS_BY_SOURCE: Record<AskSourcePage, string | null> = {
  members: PLACE_PATHS.directory,
  events: PLACE_PATHS.calendar,
  // Your own points panel, an address today's page opens
  // (`LEGACY_ADDRESS_PARAMS`) until the new one learns it, and the Directory
  // ranked by points, which the new Directory reads (`?sort=points`, 3D2).
  points: standingHref("points"),
  standings: POINTS_STANDINGS_HREF,
  dues: null,
  tasks: PLACE_PATHS.calendar,
};

/**
 * Where a source opens in the new app, or null when it opens no page: the
 * document in Resources, the meeting's minutes, the message in its channel
 * or its thread, or the page its live data came from. Which sources open at all is
 * `askSourceOpenTarget`, shared with the phone and today's web; the
 * document's address is the app's one link shape (`frappLinkWebHref`), and a
 * message's is chat's (`chatDeepLink`). Minutes open where a press on them opens anywhere
 * in the new look (3B12, #7290; `minutesOpening`): posted on their
 * meeting's page, a draft in the editor, found in `minutes` (the list
 * `useMinutesMeetings` reads); minutes not in it yet keep their own
 * `/meetings/<id>`, which the new look hands on the same way
 * (`events/meeting-address.tsx`). A backwork file downloads instead.
 */
export function askSourceHref(
  source: AskSource,
  minutes?: ReadonlyMap<string, Pick<MeetingSummary, "event_id" | "status">>,
): string | null {
  const target = askSourceOpenTarget(source);
  if (!target) return null;
  switch (target.type) {
    case "document":
      return frappLinkWebHref({
        id: source.id,
        kind: "document",
        document_id: target.document_id,
      });
    case "meeting": {
      const meeting = minutes?.get(target.meeting_id);
      if (meeting) {
        const opening = minutesOpening(target.meeting_id, meeting);
        if (opening.kind !== "today") return minutesOpeningWebHref(opening);
      }
      return frappLinkWebHref({
        id: source.id,
        kind: "minutes",
        meeting_id: target.meeting_id,
      });
    }
    case "message":
      return chatDeepLink({
        channelId: target.channel_id,
        threadRootId: target.thread_root_id,
        messageId: target.message_id,
      });
    case "page":
      return PAGE_PATHS_BY_SOURCE[target.page];
    case "backwork":
      return null;
  }
}
