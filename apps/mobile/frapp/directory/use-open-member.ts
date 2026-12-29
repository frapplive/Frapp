import { useCallback, useMemo } from "react";
import { useConversationPeople } from "@repo/hooks/conversation-people";
import { useChapterRoster } from "@repo/hooks/use-members";
import { personPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";

/**
 * Opens a person from their name, wherever it is: a chat's names, faces and
 * `@` chips, a channel's members, who reacted, a Directory row. A member's
 * page is pushed over it, so Back comes back; yours is your Profile tab.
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
 * Whether someone drawn here has a page to open: anyone in a chapter's own
 * places, and between chapters only the people of the viewer's own chapter.
 */
export function useHasPage(): (userId: string) => boolean {
  const between = useConversationPeople() !== null;
  const roster = useChapterRoster().data;
  const own = useMemo(
    () => new Set(roster?.map((member) => member.user_id)),
    [roster],
  );
  return (userId) => !between || own.has(userId);
}
