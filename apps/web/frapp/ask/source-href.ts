import {
  askSourceOpenTarget,
  frappLinkWebHref,
  type AskSource,
  type AskSourcePage,
} from "@repo/validation";
import {
  POINTS_STANDINGS_HREF,
  standingHref,
} from "@/lib/standing/standing-doors";
import { PLACE_PATHS } from "../shell/pages";

/**
 * Where each live-data source opens in the new app. Dues has no page: it is
 * off for the beta (`askSourceOpenTarget` says so for both apps). A member's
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
 * document in Resources, the meeting's minutes, the message in its channel,
 * or the page its live data came from. Which sources open at all is
 * `askSourceOpenTarget`, shared with the phone and today's web; the
 * document, minutes and message addresses are the app's one link shape
 * (`frappLinkWebHref`). A backwork file downloads instead.
 */
export function askSourceHref(source: AskSource): string | null {
  const target = askSourceOpenTarget(source);
  if (!target) return null;
  switch (target.type) {
    case "document":
      return frappLinkWebHref({
        id: source.id,
        kind: "document",
        document_id: target.document_id,
      });
    case "meeting":
      return frappLinkWebHref({
        id: source.id,
        kind: "minutes",
        meeting_id: target.meeting_id,
      });
    case "message":
      return frappLinkWebHref({
        id: source.id,
        kind: "message",
        channel_id: target.channel_id,
        message_id: target.message_id,
      });
    case "page":
      return PAGE_PATHS_BY_SOURCE[target.page];
    case "backwork":
      return null;
  }
}
