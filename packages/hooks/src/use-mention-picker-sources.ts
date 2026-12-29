import { useMemo } from "react";
import {
  nicknamesOf,
  shownName,
  spacedMentionNames,
  withNicknameAliases,
} from "@repo/validation";
import {
  asMentionCandidate,
  useConversationPeople,
} from "./conversation-people";
import { useChannelMembers } from "./use-chat";
import { useChapterRoster } from "./use-members";
import { useMentionRoles } from "./use-roles";

/**
 * Who a channel's `@` picker offers (#6783, #6765): the chapter roster
 * narrowed to the members who can read the channel, and the roles as that
 * channel counts them. A member who can't read it would never get the
 * mention (the push worker notifies readers only, and the send stores
 * mentions of readers only), so the picker doesn't offer them, as Shawn
 * asked: stricter than Slack's "isn't in this channel" warning.
 *
 * Who reads it is `GET /v1/channels/:id/members`, the channel's member list,
 * which the server answers by the push worker's own rule, so the picker, the
 * list beside the channel and who a mention notifies can't disagree.
 *
 * Until the channel's reads land (or if one fails), the chapter-wide roster
 * and roles stand in: the send narrows the mentions anyway, so the fallback
 * costs a name that stays plain text, never a ping. Picker only: chips and
 * readers of the text keep the chapter-wide data, since a message's names
 * are resolved chapter-wide.
 *
 * In a conversation between chapters it is the people who are in it now, and
 * no roles, with nothing standing in: the chapter's roster is mostly people
 * who aren't there.
 */
export function useMentionPickerSources(channelId: string | null | undefined) {
  const people = useConversationPeople();
  const between = people?.channelId === channelId ? people : null;
  const enabled = !between;
  const roster = useChapterRoster().data;
  const readers = useChannelMembers(channelId, { enabled }).data;
  const chapterRoles = useMentionRoles(null, { enabled }).data;
  const channelRoles = useMentionRoles(channelId, { enabled }).data;
  const members = useMemo(() => {
    if (between) {
      return between.people
        ?.filter((person) => person.here)
        .map((person) => ({
          ...asMentionCandidate(person),
          avatar_url: person.avatar_url,
          real_name: person.name,
        }));
    }
    if (!roster) return roster;
    const ids =
      channelId && readers
        ? new Set(readers.map((reader) => reader.user_id))
        : null;
    // A member with a nickname is offered, and written, by it (#8231); the
    // pick carries their id, so the send reaches them whatever it reads.
    return roster
      .filter((member) => !ids || ids.has(member.user_id))
      .map((member) => ({
        ...member,
        display_name: shownName(member.display_name, member.nickname),
        // Typing their real name still finds them (`mentionSuggestions`).
        real_name: member.display_name,
      }));
  }, [between, roster, channelId, readers]);
  // The names with a space in them stay chapter-wide, since a message's text
  // is read chapter-wide: a pick inside "@Jane Doe" replaces all of it. A
  // spaced nickname is one of them.
  const spacedNames = useMemo(
    () =>
      between
        ? spacedMentionNames((between.people ?? []).map(asMentionCandidate), [])
        : spacedMentionNames(
            withNicknameAliases(roster ?? [], nicknamesOf(roster ?? [])),
            (chapterRoles ?? []).map((role) => role.name),
          ),
    [between, roster, chapterRoles],
  );
  return {
    members,
    roles: between
      ? []
      : ((channelId ? channelRoles : undefined) ?? chapterRoles),
    spacedNames,
  };
}
