import {
  askSourceOpenTarget,
  type AskSource,
  type AskSourcePage,
} from "@repo/validation";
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
 * conversation, at the message, and a page its live data came from. A
 * document or a backwork file fetches its link instead, and minutes open
 * today's minutes screen, as the rest of the new tree opens them
 * (`frapp/events/minutes-bar.tsx`), so both answer null here and
 * `useAskSourceOpener` does the rest.
 */
export function askSourcePath(source: AskSource): string | null {
  const target = askSourceOpenTarget(source);
  if (!target) return null;
  switch (target.type) {
    case "message":
      return channelPath(target.channel_id, target.message_id);
    case "page":
      return PAGES[target.page];
    default:
      return null;
  }
}
