import {
  CONVERSATION_READ_STATUS_LABEL,
  type ConversationReadStatus,
} from "@repo/chat-core/channel-preview";
import type { FaceProps } from "../face/face.model";

export type ConversationRowProps<Photo = string> = {
  /** The other person, or a group's name. */
  title: string;
  /** Their photo or color. A group has neither. */
  face?: Pick<FaceProps<Photo>, "src" | "tint">;
  /** The last thing said, `null` for a hidden conversation, whose isn't read. */
  line: string | null;
  status?: ConversationReadStatus | null;
  /** What is new in it, in words, `null` when nothing is. */
  unread?: string | null;
};

/** Its recorded name: what it says is people's names and words. */
export const CONVERSATION_ROW_TRACK = "Conversation row";

/** The row in words, in the order it is read. */
export const conversationSpoken = ({
  title,
  unread,
  status,
  line,
}: Omit<ConversationRowProps<unknown>, "face">) =>
  [title, unread, status && CONVERSATION_READ_STATUS_LABEL[status], line]
    .filter(Boolean)
    .join(", ");
