import { settingEntryById, settingWebPath } from "@repo/hooks/settings-search";
import {
  buildFindResults as buildSharedFindResults,
  type FindInput,
  type FindResult as SharedFindResult,
  type FindTarget,
} from "@repo/hooks/find-results";
import { WEB_ADDRESS_PARAMS, documentWebHref } from "@repo/validation";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { eventDeepLink } from "@/lib/events/event-links";

/**
 * What the Find dialog lists: the shared list (`@repo/hooks`
 * `find-results.ts`, which the phone's Ask field reads too, #4904), each
 * row with the dashboard page it opens. The ranking, the caps and the date
 * hints are the shared builder's; only where a row goes is web's.
 */
export {
  ALL_GROUP_LIMIT,
  FIND_GROUPS,
  backworkHint,
  type FindFilter,
  type FindGroup,
  type FindInput,
} from "@repo/hooks/find-results";

export type FindResult = SharedFindResult & { href: string };

/** The dashboard page a result opens. */
function findHref(target: FindTarget): string {
  switch (target.type) {
    case "channel":
      return chatDeepLink({ channelId: target.channelId ?? undefined });
    case "message":
      return chatDeepLink({
        channelId: target.channelId,
        messageId: target.messageId ?? undefined,
      });
    case "member":
      // The member's own page in the Directory (#6046).
      return target.userId
        ? `/members?${WEB_ADDRESS_PARAMS.members.member}=${encodeURIComponent(target.userId)}`
        : "/members";
    case "event":
      // The event itself, docked in place of the Calendar (#6043).
      return target.eventId ? eventDeepLink(target.eventId) : "/events";
    case "backwork":
      return "/backwork";
    case "document":
      return documentWebHref(target.documentId);
    case "setting": {
      // The settings page it lives on, scrolled to it and lit.
      const entry = settingEntryById(target.settingId);
      return (entry && settingWebPath(entry)) ?? "/settings";
    }
  }
}

export function buildFindResults(input: FindInput): FindResult[] {
  return buildSharedFindResults(input).map((result) => ({
    ...result,
    href: findHref(result.target),
  }));
}
