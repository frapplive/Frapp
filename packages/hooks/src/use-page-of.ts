"use client";

import { useCallback, useMemo } from "react";
import { isOneToOne } from "@repo/validation";
import { useConversationPeople } from "./conversation-people";
import { useChapterRoster } from "./use-members";

/**
 * What someone's name opens: a member of the viewer's own chapter has a page
 * there, and someone at another chapter a card, for the chapter they are here
 * for.
 */
export type PersonPage =
  | { kind: "member"; userId: string }
  | { kind: "outside"; userId: string; chapterId: string };

/**
 * What someone drawn here opens, or `null` for nothing. In a chapter's own
 * places it is a member's page. Between chapters:
 *
 * - With one other person, their name is always the card: they can be in the
 *   viewer's chapter too, and here they speak for the other one.
 * - In a council's channels the viewer's own chapter's people open their page,
 *   and the rest the card, which the server answers for the people it lets the
 *   viewer write to: in the announcements, between two chapters, not everyone.
 * - In a group it goes by the chapter each is there for: someone on the roster
 *   here too can be in it for their other one.
 * - Someone who isn't here any more opens nothing.
 */
export function usePageOf(): (userId: string) => PersonPage | null {
  const between = useConversationPeople();
  const roster = useChapterRoster().data;
  const own = useMemo(
    () => new Set(roster?.map((member) => member.user_id)),
    [roster],
  );
  return useCallback(
    (userId) => {
      const member = { kind: "member", userId } as const;
      if (!between) return member;
      const { personById, type, viewerId } = between;
      if (userId === viewerId) return member;
      const person = personById.get(userId);
      if (type === "SHARED_GROUP") {
        const ownChapterId = viewerId && personById.get(viewerId)?.chapter_id;
        if (ownChapterId && person?.chapter_id === ownChapterId) {
          return person.here || own.has(userId) ? member : null;
        }
      } else if (!isOneToOne({ type }) && own.has(userId)) return member;
      if (!person?.here || !person.chapter_id) return null;
      if (
        type === "COUNCIL_ANNOUNCEMENTS" &&
        !person.council &&
        !(viewerId && personById.get(viewerId)?.council)
      ) {
        return null;
      }
      return { kind: "outside", userId, chapterId: person.chapter_id };
    },
    [between, own],
  );
}
