import {
  askSourceOpenTarget,
  type AskSource,
  type AskSourcePage,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { chatDeepLink } from "@/lib/chat/chat-links";
import {
  POINTS_STANDINGS_HREF,
  standingHref,
} from "@/lib/standing/standing-doors";

/**
 * `/documents?document=<id>` opens that file in the viewer: today's
 * (`documents-page.tsx`), or the new look's (`frapp/resources/resource-file.tsx`)
 * with the preview switch on.
 */
const DOCUMENT_LINK_PARAM = WEB_ADDRESS_PARAMS.documents.document;

/**
 * The dashboard route each live-data source opens. Dues has no web page: it
 * is off for the beta (`askSourceOpenTarget` says so for both apps), and web
 * has no Dues page to open even once it is back.
 */
const PAGE_ROUTES: Record<AskSourcePage, string | null> = {
  members: "/members",
  events: "/events",
  // "How many points do I have" cites the member's own points; "who leads"
  // cites the standings, which live in the Directory (#5950).
  points: standingHref("points"),
  standings: POINTS_STANDINGS_HREF,
  dues: null,
  // The member's tasks are Activity's since the Tasks page folded in (#5948).
  tasks: "/activity",
};

/**
 * Where a source opens on web, or null when this build has no page for it:
 * the document in the viewer, the meeting's minutes, the message in its
 * channel, or the page the live data came from. Which sources open at all
 * is `askSourceOpenTarget` in `@repo/validation`, shared with the phone; this
 * is only web's routes for them. A source with no link is still shown, as
 * plain text (`ask.ts`: kinds and targets are open strings).
 */
export function askSourceHref(source: AskSource): string | null {
  const target = askSourceOpenTarget(source);
  if (!target) return null;
  switch (target.type) {
    case "document":
      return `/documents?${DOCUMENT_LINK_PARAM}=${encodeURIComponent(target.document_id)}`;
    case "meeting":
      return `/meetings/${encodeURIComponent(target.meeting_id)}`;
    case "message":
      return chatDeepLink({
        channelId: target.channel_id,
        messageId: target.message_id,
      });
    case "page":
      return PAGE_ROUTES[target.page];
    // Not a page: a tap downloads the file (`askSourceBackworkId`).
    case "backwork":
      return null;
  }
}
