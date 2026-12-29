import type { BlockState } from "@repo/chat-core/blocks";
import { messageFlagView } from "@repo/chat-core/flags";
import {
  authorProfileUserId,
  mentionedUserId,
} from "@repo/chat-core/profile-targets";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  SYSTEM_SENDER_ID,
  nicknamesOf,
  withNicknameAliases,
  type MentionCandidate,
  type MentionChipRole,
  type MentionChipTargets,
} from "@repo/validation";
import { forwardedFacts } from "./chat-row-facts";
import { resolveAuthorAvatar, resolveAuthorLabel } from "./display-names";
import type { SenderTag } from "./conversation-people";
import type { MemberAvatarTint } from "./member-avatar-color";

/**
 * Who a chat row's people are, worked out once for web's and the phone's new
 * chat (#7602). Each app kept its own copy of this until 2026-12-10, and the
 * copies drifted: the phone's had the mention targets and a face by id,
 * web's had neither, so web chipped `@New Member` as `@New` and both drew a
 * thread's repliers as initials. What differs per app stays there: Frapp's
 * crest (`systemAvatar`) and where a profile opens.
 *
 * It holds no query: `useChatRowPeople` reads the roster, the imported
 * pictures and the channels, and hands them in.
 */

/** A person as a `Face` draws them: their name, photo and initials' tint. */
export type ChatPersonFace<Src> = {
  name: string;
  src: Src | string | null;
  tint: MemberAvatarTint | null;
};

/** A message's sender, as its row draws them. */
export type ChatRowAuthor<Src> = ChatPersonFace<Src> & {
  /** Their highest coloured role's colour, already contrast-checked. */
  roleColor: string | null;
  /** Whose profile the name and face open (`authorProfileUserId`). */
  profileId: string | null;
  /** The chapter they wrote for, in a conversation between chapters. */
  tag: SenderTag | null;
};

/** What `chatRowPeople` reads: `useMemberDisplayNames` and two lists. */
export interface ChatRowPeopleInput<Src> {
  /** A member's real name (`useMemberDisplayNames().nameFor`). */
  nameFor: (userId: string) => string | null;
  /**
   * The name chat shows: their nickname, else their real name
   * (`chatNameFor`, #8231). Defaults to `nameFor`.
   */
  chatNameFor?: (userId: string) => string | null;
  avatarFor: (userId: string) => string | null;
  avatarTintFor: (userId: string) => MemberAvatarTint | null;
  roleColorFor: (userId: string) => string | null;
  /** Imported authors' own pictures (`useAuthorAvatars`, #1231). */
  imported: Parameters<typeof resolveAuthorAvatar>[2];
  /** The viewer's channels (`useChannels`), for a forwarded copy's home. */
  channels: Parameters<typeof forwardedFacts>[1]["channels"];
  viewerId: string | null;
  /**
   * Frapp's crest, on a post the system wrote (#6133). Called only when
   * such a post is drawn: the phone's is a bundled image it reads then.
   */
  systemAvatar: () => Src;
  /** The sender's chapter and role, in a conversation between chapters. */
  tagFor?: (message: ChatMessage) => SenderTag | null;
  /**
   * Whether someone who can be named here has a profile here to open. Left
   * out where everyone named is in the chapter.
   */
  opens?: (userId: string) => boolean;
}

export function chatRowPeople<Src>(input: ChatRowPeopleInput<Src>) {
  const { avatarFor, avatarTintFor, roleColorFor } = input;
  const { imported, channels, viewerId, systemAvatar, tagFor, opens } = input;
  const opened = (userId: string | null) =>
    userId && (opens?.(userId) ?? true) ? userId : null;
  const realNameFor = input.nameFor;
  const nameFor = input.chatNameFor ?? realNameFor;
  // An `@` chip may spell either name: an old message names a member by the
  // real name they had before their nickname.
  const mentionNamesFor = (userId: string): string[] | null => {
    const real = realNameFor(userId);
    const shown = nameFor(userId);
    const names = [real, shown].filter((name): name is string => !!name);
    return names.length > 0 ? [...new Set(names)] : null;
  };
  const nameOf = (userId: string) =>
    resolveAuthorLabel({ sender_id: userId }, nameFor, null);
  return {
    authorOf: (message: ChatMessage): ChatRowAuthor<Src> => ({
      name: resolveAuthorLabel(message, nameFor, null),
      src:
        message.sender_id === SYSTEM_SENDER_ID
          ? systemAvatar()
          : resolveAuthorAvatar(message, avatarFor, imported),
      tint: message.sender_id ? avatarTintFor(message.sender_id) : null,
      roleColor: message.sender_id ? roleColorFor(message.sender_id) : null,
      // `null` for someone the roster doesn't list: no one to open.
      profileId: opened(authorProfileUserId(message, nameFor)),
      tag: tagFor?.(message) ?? null,
    }),
    /** A person's name by id: a reaction's list, a quote. */
    nameOf,
    /** A person's face by id: who answered a thread, who reacted (#6627). */
    faceOf: (userId: string): ChatPersonFace<Src> => ({
      name: nameOf(userId),
      src: avatarFor(userId),
      tint: avatarTintFor(userId),
    }),
    /** Who an `@` chip in the message names (`mentionedUserId`). */
    mentionedIn: (message: ChatMessage, handle: string) =>
      opened(mentionedUserId(message, handle, mentionNamesFor)),
    /** A forwarded copy's author and channel, as the block list leaves it. */
    forwardOf: (message: ChatMessage, blockState: BlockState) =>
      forwardedFacts(message, { nameFor, blockState, viewerId, channels }),
    /** Its flag and who put it there, as the block list leaves them. */
    flagOf: (message: ChatMessage, blockState: BlockState) =>
      messageFlagView(message, viewerId, blockState, nameFor),
  };
}

/**
 * Who a conversation's `@` words could have addressed, which a row's chips
 * are read against (`useMentionChips`): the chapter's names
 * (`useChapterRoster`) and its roles (`useMentionRoles`), chapter-wide,
 * since a message's names are resolved chapter-wide. Mount the result in
 * `MentionChipTargetsContext.Provider` around every list of rows, memoized
 * on the two reads; a list without it chips a spaced name by its first word
 * alone and every `@` word of a message that pinged anyone (#6794).
 */
export function mentionTargets(
  members:
    readonly (MentionCandidate & { nickname?: string | null })[] | undefined,
  roles: readonly MentionChipRole[] | undefined,
): MentionChipTargets {
  // A nickname names its member too (#8231), as the server resolves it, so
  // `@Jordo` chips the member it pinged.
  const named = members
    ? withNicknameAliases(members, nicknamesOf(members))
    : undefined;
  // `roles` by id too, so a message's saved role picks chip by the role's
  // name and colour now (#7614).
  return {
    members: named,
    roleNames: roles?.map((role) => role.name),
    roles,
  };
}
