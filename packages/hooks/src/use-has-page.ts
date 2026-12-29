"use client";

import { useCallback, useMemo } from "react";
import { useConversationPeople } from "./conversation-people";
import { useChapterRoster } from "./use-members";

/**
 * Whether someone drawn here has a page to open: anyone in a chapter's own
 * places, and between chapters only the people of the viewer's own chapter,
 * because the server answers no one else's.
 */
export function useHasPage(): (userId: string) => boolean {
  const between = useConversationPeople() !== null;
  const roster = useChapterRoster().data;
  const own = useMemo(
    () => new Set(roster?.map((member) => member.user_id)),
    [roster],
  );
  return useCallback((userId) => !between || own.has(userId), [between, own]);
}
