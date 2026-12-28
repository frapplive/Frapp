import {
  CONVERSATION_READ_STATUS_LABEL,
  type ConversationReadStatus,
} from "@repo/chat-core/channel-preview";

export type ReadMarkProps = { status: ConversationReadStatus };

/** One check for sent, two for read, and the word for either. */
export const readMarkDrawn = (status: ConversationReadStatus) =>
  ({
    symbol: status === "read" ? "readAll" : "check",
    words: CONVERSATION_READ_STATUS_LABEL[status],
  }) as const;
