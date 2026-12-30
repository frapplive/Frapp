import { useCallback } from "react";
import { useConversationPeople } from "@repo/hooks/conversation-people";
import { usePageOf } from "@repo/hooks/use-page-of";
import { otherPersonPath, personPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";

/**
 * Opens a member of the viewer's own chapter from their name: a channel's
 * members, a Directory row. Their page is pushed over it, so Back comes back;
 * yours is your Profile tab.
 */
export function useOpenMember(
  viewerId: string | null | undefined,
): (userId: string) => void {
  const nav = useShellNav();
  return useCallback(
    (userId) => nav(personPath(userId, viewerId)),
    [nav, viewerId],
  );
}

/**
 * What a press on someone in a conversation does: a chat's names, faces and
 * `@` chips, who is in it, who reacted. A member's page, or the card of
 * someone at another chapter; `undefined` for whoever has neither
 * (`usePageOf`). Read inside the conversation, whose people say which.
 */
export function useOpenPerson(
  viewerId: string | null | undefined,
): (userId: string) => (() => void) | undefined {
  const nav = useShellNav();
  const pageOf = usePageOf();
  const openIn = useConversationPeople()?.channelId;
  return useCallback(
    (userId) => {
      const page = pageOf(userId);
      if (!page) return undefined;
      const path =
        page.kind === "member"
          ? personPath(userId, viewerId)
          : otherPersonPath(userId, page.chapterId, { openIn });
      return () => nav(path);
    },
    [nav, pageOf, openIn, viewerId],
  );
}
