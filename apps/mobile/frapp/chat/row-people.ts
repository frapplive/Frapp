import { useMemo } from "react";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  resolveAuthorAvatar,
  resolveAuthorLabel,
  useHanukkahCandles,
  useHolidayFlair,
  useMemberDisplayNames,
} from "@repo/hooks";
import { SYSTEM_SENDER_ID } from "@repo/validation";
import type { RowKit } from "./message-row";

/**
 * Who wrote each row, made once per screen, for a channel and for a thread
 * pushed over it (#6979): the sender's name, face, initials' colour and
 * role mark, a person's name by id (a thread summary's faces), and the
 * Holiday season's flair. One home, so a thread's rows name people as its
 * channel's do.
 */
export function useRowPeople(): Pick<RowKit, "authorOf" | "nameOf" | "flair"> {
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
      flair: { on: flairOn, candles },
    }),
    [nameFor, avatarFor, avatarTintFor, roleColorFor, flairOn, candles],
  );
}
