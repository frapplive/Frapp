import { isBetweenChapters, isDirectChannel } from "@repo/validation";
import { useMemo } from "react";
import { onePerPerson, useSharedPeople } from "./conversation-people";
import { useChannelMembers } from "./use-chat";
import { useChapterRoster } from "./use-members";

/**
 * Who can read a conversation, by id: a channel's readers, or a direct
 * conversation's own people; `null` while that isn't known. What a card
 * counts against ("24 of 47 voted", "6 of 7 answered") and names as still to
 * answer, on web and the phone, and in a thread as in its conversation.
 *
 * A direct conversation keeps the ids of people who have left the chapter.
 * They are left out once the roster has loaded, as the server leaves them out
 * when it asks whether everyone has answered. A conversation between chapters
 * is read by the people in it now, whom its own read lists.
 */
export function useConversationReaders(channel: {
  id: string;
  type: string;
  member_ids?: readonly string[] | null;
}): readonly string[] | null {
  const direct = isDirectChannel(channel);
  const between = isBetweenChapters(channel);
  const shared = useSharedPeople(between ? channel.id : null).data?.people;
  const readers = useChannelMembers(channel.id, {
    enabled: !direct && !between,
  }).data;
  const roster = useChapterRoster().data;
  const people = channel.member_ids;
  return useMemo(() => {
    if (between) {
      return shared
        ? onePerPerson(shared)
            .filter((person) => person.here)
            .map((person) => person.user_id)
        : null;
    }
    if (!direct) return readers?.map((reader) => reader.user_id) ?? null;
    if (!people || !roster) return people ?? null;
    const here = new Set(roster.map((member) => member.user_id));
    return people.filter((id) => here.has(id));
  }, [between, shared, direct, readers, people, roster]);
}
