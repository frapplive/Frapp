import { Check, CheckCheck } from "lucide-react";
import {
  CONVERSATION_READ_STATUS_LABEL,
  type ConversationReadStatus,
} from "@repo/chat-core/channel-preview";
import { cn } from "../ui/cn";

const READ_CHECK_CLASSES: Record<ConversationReadStatus, string> = {
  sent: "fr:text-text-faint",
  read: "fr:text-accent-text",
};

/**
 * Whether your last direct message was read (#5519, R6DMs): one check sent,
 * two in the chapter's colour read. The server says which, and honours each
 * member's Read receipts switch (`conversationReadStatus`).
 */
export function ReadCheck({ status }: { status: ConversationReadStatus }) {
  const Mark = status === "read" ? CheckCheck : Check;
  return (
    <Mark
      role="img"
      aria-label={CONVERSATION_READ_STATUS_LABEL[status]}
      className={cn(
        "fr:size-icon-small fr:shrink-0",
        READ_CHECK_CLASSES[status],
      )}
    />
  );
}

/** The same, with its word, under your last message in the conversation. */
export function ReadLine({ status }: { status: ConversationReadStatus }) {
  return (
    <p className="fr:m-0 fr:mt-1 fr:flex fr:items-center fr:gap-1 fr:text-meta fr:text-text-muted">
      <ReadCheck status={status} />
      <span aria-hidden="true">{CONVERSATION_READ_STATUS_LABEL[status]}</span>
    </p>
  );
}
