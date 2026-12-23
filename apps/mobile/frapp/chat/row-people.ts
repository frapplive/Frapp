import { useMemo } from "react";
import type { ChatMessage } from "@repo/chat-core/types";
import { useChatRowPeople } from "@repo/hooks/use-chat-row-people";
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
 * pushed over it (#6979). The people are web's too (`useChatRowPeople`). The
 * phone's own: where a name, a face or an `@` chip opens, the member's
 * profile sheet (#3726; `member-sheet.tsx`). A reply's quote is
 * `useReplyQuotes` (`@repo/hooks`), read by each row for its own parent.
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
  const people = useChatRowPeople({
    channelId,
    messages,
    viewerId,
    systemAvatar,
  });
  return useMemo(
    () => ({
      ...people,
      openProfile: (userId: string) => openMember(userId),
    }),
    [people, openMember],
  );
}
