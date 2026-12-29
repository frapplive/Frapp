import { useMemo } from "react";
import type { MentionCandidate } from "@repo/validation";
import type { MemberAvatarTint } from "./member-avatar-color";
import { useConversationPeople } from "./conversation-people";
import { useChannelMembers } from "./use-chat";
import { useMemberDisplayNames } from "./use-members";
import { useMentionPickerSources } from "./use-mention-picker-sources";

/** A role as the `@` list offers it: a subset of `MentionRoleDto`. */
export interface MentionRoleRow {
  role_id: string;
  name: string;
  mentionable: boolean;
  kind?: string;
  group_kind?: string | null;
  /** How many members the mention reaches, here (#6744, #6765). */
  member_count?: number | null;
  /** Its stored color, which its row and its chip in a message wear (#7614). */
  color?: string | null;
}

/** A person as the list offers them: a subset of the roster's row. */
export interface MentionMemberRow extends MentionCandidate {
  avatar_url?: string | null;
}

/** Who the `@` offers in one conversation. */
export interface ComposerMentions {
  members: readonly MentionMemberRow[];
  roles: readonly MentionRoleRow[];
  /** The chapter's names with a space in them (`spacedMentionNames`). */
  spacedNames: readonly string[];
  /**
   * A person's title, their highest-ranked office (`officeTitle`); between
   * chapters, a chapter's officer's is their chapter.
   */
  titleOf: (userId: string) => string | null;
  avatarFor: (userId: string) => string | null;
  avatarTintFor: (userId: string) => MemberAvatarTint;
}

/**
 * Who a conversation's `@` offers: its readers and the roles as it counts them
 * (`useMentionPickerSources`, #6783, #6765), each person's title from the
 * channel's member list, and their face from the roster.
 *
 * The reads are cached queries a thread's reply shares with its conversation,
 * so a reply asks for nothing more. A direct conversation, whose header counts
 * no readers, reads its member list here: a group's `@` offers only its own
 * people. Between chapters, where everyone may hold the same job, a chapter's
 * officer is told apart by their chapter.
 */
export function useComposerMentions(channelId: string): ComposerMentions {
  const picker = useMentionPickerSources(channelId);
  const between = useConversationPeople();
  const readers = useChannelMembers(channelId, { enabled: !between }).data;
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  const titles = useMemo(
    () =>
      new Map(
        between
          ? between.people?.map((person) => [
              person.user_id,
              person.council || !person.chapter_id
                ? person.title
                : (between.chapterById.get(person.chapter_id)?.name ?? null),
            ])
          : readers?.map((reader) => [reader.user_id, reader.title ?? null]),
      ),
    [between, readers],
  );
  return useMemo(
    () => ({
      members: picker.members ?? [],
      roles: picker.roles ?? [],
      spacedNames: picker.spacedNames,
      titleOf: (userId: string) => titles.get(userId) ?? null,
      avatarFor,
      avatarTintFor,
    }),
    [
      picker.members,
      picker.roles,
      picker.spacedNames,
      titles,
      avatarFor,
      avatarTintFor,
    ],
  );
}
