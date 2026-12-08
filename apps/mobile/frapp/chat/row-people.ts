import { useMemo } from "react";
import { reactionActionType, type ChatMessage } from "@repo/chat-core/types";
import {
  resolveAuthorAvatar,
  resolveAuthorLabel,
  useChapterRoster,
  useHanukkahCandles,
  useHolidayFlair,
  useMemberDisplayNames,
  useMentionRoles,
} from "@repo/hooks";
import { SYSTEM_SENDER_ID } from "@repo/validation";
import type { RowKit } from "./message-row";

/** A person as a `Face` draws them: their name, photo and initials' tint. */
export type PersonFace = {
  name: string;
  src: string | null;
  tint: { fill: string; text: string } | null;
};

/**
 * Who wrote each row, made once per screen, for a channel and for a thread
 * pushed over it (#6979): the sender's name, face, initials' colour and
 * role mark, a person's name by id (a thread summary's faces), and the
 * Holiday season's flair. One home, so a thread's rows name people as its
 * channel's do.
 */
export function useRowPeople(): Pick<
  RowKit,
  "authorOf" | "nameOf" | "flair"
> & {
  faceOf: (userId: string) => PersonFace;
} {
  const {
    nameFor,
    avatarFor,
    avatarTintFor,
    roleColorFor,
    isPending: namesPending,
  } = useMemberDisplayNames();
  // Not until the chapter's names have loaded, as in today's chat: a hat
  // beside a name that is about to change belongs to nobody (#6149).
  const flairOn = useHolidayFlair() && !namesPending;
  const candles = useHanukkahCandles();
  return useMemo(
    () => ({
      authorOf: (message: ChatMessage) => ({
        name: resolveAuthorLabel(message, nameFor, null),
        src: resolveAuthorAvatar(message, avatarFor, undefined),
        tint: message.sender_id ? avatarTintFor(message.sender_id) : null,
        roleColor: message.sender_id ? roleColorFor(message.sender_id) : null,
        // A post the system wrote gets none, as in today's chat.
        flair: message.sender_id !== SYSTEM_SENDER_ID,
      }),
      nameOf: (userId: string) =>
        resolveAuthorLabel({ sender_id: userId }, nameFor, null),
      // A person's face by id, from the same directory: who reacted (#6627).
      faceOf: (userId: string) => ({
        name: resolveAuthorLabel({ sender_id: userId }, nameFor, null),
        src: avatarFor(userId),
        tint: avatarTintFor(userId),
      }),
      flair: { on: flairOn, candles },
    }),
    [nameFor, avatarFor, avatarTintFor, roleColorFor, flairOn, candles],
  );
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
 * Who a conversation's `@` words could have addressed, which a row's chips
 * are read against (`useMentionChips`): the chapter's names and its roles,
 * chapter-wide, since a message's names are resolved chapter-wide. The
 * roster is the read `useMemberDisplayNames` already makes.
 */
export function useMentionTargets() {
  const members = useChapterRoster().data;
  const roles = useMentionRoles().data;
  return useMemo(
    () => ({ members, roleNames: roles?.map((role) => role.name) }),
    [members, roles],
  );
}
