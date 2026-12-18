import { useMemo } from "react";
import { reactionActionType, type ChatMessage } from "@repo/chat-core/types";
import {
  useAuthorAvatars,
  useChannels,
  useChapterRoster,
  useHanukkahCandles,
  useHolidayFlair,
  useMemberDisplayNames,
  useMentionRoles,
} from "@repo/hooks";
import { chatRowPeople, mentionTargets } from "@repo/hooks/chat-row-people";
import { SYSTEM_SENDER_ID } from "@repo/validation";
import { useOpenMember } from "../directory/member-sheet";
import type { RowKit } from "./message-row";
import { systemAvatar } from "./system-avatar";

/** A person as a `Face` draws them: their name, photo and initials' tint. */
export type PersonFace = Pick<
  ReturnType<RowKit["authorOf"]>,
  "name" | "src" | "tint"
>;

/**
 * Who wrote each row, made once per screen, for a channel and for a thread
 * pushed over it (#6979). The people themselves are web's too
 * (`chatRowPeople`, #7602): the sender's name, face, initials' colour and
 * role mark, a person's name and face by id (a thread summary's faces, who
 * reacted, #6627), whose profile sheet a tap on the name, the face or an
 * `@` chip opens (#3726; `member-sheet.tsx`), a forwarded copy's author and channel (#4864). The phone's
 * own: Frapp's bundled crest, the Holiday season's flair, and where a
 * profile opens. A reply's quote is `useReplyQuotes` (`@repo/hooks`), read
 * by each row for its own parent.
 */
export function useRowPeople(input: {
  channelId: string;
  /** The rows on screen, for their imported authors' pictures. */
  messages: readonly ChatMessage[];
  viewerId: string | null;
}): Pick<
  RowKit,
  "authorOf" | "nameOf" | "flair" | "openProfile" | "mentionedIn" | "forwardOf"
> & {
  faceOf: (userId: string) => PersonFace;
} {
  const { channelId, messages, viewerId } = input;
  const openMember = useOpenMember(viewerId);
  const imported = useAuthorAvatars(channelId, messages as ChatMessage[]).data;
  const channels = useChannels().data;
  const {
    nameFor,
    chatNameFor,
    avatarFor,
    avatarTintFor,
    roleColorFor,
    isPending: namesPending,
  } = useMemberDisplayNames();
  // Not until the chapter's names have loaded, as in today's chat: a hat
  // beside a name that is about to change belongs to nobody (#6149).
  const flairOn = useHolidayFlair() && !namesPending;
  const candles = useHanukkahCandles();
  return useMemo(() => {
    const { authorOf, ...people } = chatRowPeople({
      nameFor,
      // Chat names a member by their nickname when they have one (#8231).
      chatNameFor,
      avatarFor,
      avatarTintFor,
      roleColorFor,
      imported,
      channels,
      viewerId,
      systemAvatar,
    });
    return {
      ...people,
      authorOf: (message: ChatMessage) => ({
        ...authorOf(message),
        // A post the system wrote gets no flair, as in today's chat.
        flair: message.sender_id !== SYSTEM_SENDER_ID,
      }),
      flair: { on: flairOn, candles },
      openProfile: (userId: string) => openMember(userId),
    };
  }, [
    nameFor,
    chatNameFor,
    avatarFor,
    avatarTintFor,
    roleColorFor,
    flairOn,
    candles,
    openMember,
    imported,
    channels,
    viewerId,
  ]);
}

/**
 * A reaction chip's tap, as web's: it joins the reaction or takes the
 * member's back, and isn't counted toward their frequent emoji (only a pick
 * from the quick row or the picker is, `frapp-ui.md` § Emoji picker). The
 * writes are the screen's: the channel's, or the thread's, which name the
 * row's home.
 */
export function reactionToggle(
  viewerId: string | null,
  react: (messageId: string, emoji: string) => Promise<unknown>,
  unreact: (messageId: string, emoji: string) => Promise<unknown>,
): RowKit["toggleReaction"] {
  return (message, emoji) => {
    const reactors = message.reactions[reactionActionType(emoji)] ?? [];
    const mine = !!viewerId && reactors.includes(viewerId);
    void (mine ? unreact(message.id, emoji) : react(message.id, emoji));
  };
}

/**
 * Who a conversation's `@` words could have addressed (`mentionTargets`),
 * for the provider around its rows. The roster is the read
 * `useMemberDisplayNames` already makes.
 */
export function useMentionTargets() {
  const members = useChapterRoster().data;
  const roles = useMentionRoles().data;
  return useMemo(() => mentionTargets(members, roles), [members, roles]);
}
