import {
  askSourceOpenTarget,
  frappLinkWebHref,
  type AskSource,
  type AskSourcePage,
} from "@repo/validation";
import type { OpensAt } from "@repo/ui/web/page-move";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { POINTS_STANDINGS_HREF } from "@/lib/standing/standing-doors";
import { backworkFilePath } from "../resources/backwork/backwork-paths";
import { PLACE_PATHS, profilePath } from "../shell/pages";
import { CALENDAR_TASKS_PATH } from "../tasks/task-paths";

/**
 * Where each live-data source opens. Dues has no page: its front end is gone
 * until dues is built (Paul, 2026-12-14, #7928), so a dues source is plain
 * text (`askSourceOpenTarget` says so for both apps).
 */
const PAGE_PATHS_BY_SOURCE: Record<AskSourcePage, string | null> = {
  members: PLACE_PATHS.directory,
  events: PLACE_PATHS.calendar,
  // Your own, and the Directory ranked by points.
  points: profilePath("points"),
  standings: POINTS_STANDINGS_HREF,
  dues: null,
  tasks: CALENDAR_TASKS_PATH,
};

/**
 * The address of what a source is, or null when it opens nothing: the file,
 * the minutes, the message in its channel or its thread, or the page its live
 * data came from. Which sources open at all is `askSourceOpenTarget`, shared
 * with the phone. `opens-as.ts` says where each opens, and `askSourceAt`
 * where a message does.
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
      return chatDeepLink({
        channelId: target.channel_id,
        threadRootId: target.thread_root_id,
        messageId: target.message_id,
      });
    case "page":
      return PAGE_PATHS_BY_SOURCE[target.page];
    case "backwork":
      return backworkFilePath(target.backwork_id);
  }
}

/**
 * Where a source opens, for the one its address leaves open: a message's
 * conversation is read in the middle, where one picked by name is gone to.
 */
export const askSourceAt = (source: AskSource): OpensAt | undefined =>
  askSourceOpenTarget(source)?.type === "message" ? "middle" : undefined;
