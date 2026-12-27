import type { ReactNode } from "react";
import {
  TOMBSTONE_STALE_TEXT,
  TOMBSTONE_TEXT,
} from "@repo/chat-core/block-copy";
import { auditLineText, type SystemAuditPayload } from "@repo/chat-core/cards";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatMessageTime } from "@repo/formatting";
import { useLocalDay } from "@repo/hooks/use-now";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import type { RowKit } from "./row-kit";
import {
  LEAD_GAP_CLASS,
  leadOf,
  LeadSpace,
  ROW_CLASS,
  ROW_INSET_CLASS,
} from "./row-lead";

/** A row that is one quiet line, set to the words' edge in every density. */
function QuietRow({
  kit,
  className,
  children,
}: {
  kit: RowKit;
  className: string;
  children: ReactNode;
}) {
  const lead = leadOf(kit);
  return (
    <div
      role="listitem"
      className={cn(
        ROW_CLASS,
        ROW_INSET_CLASS,
        LEAD_GAP_CLASS[lead],
        "fr:py-1",
      )}
    >
      <LeadSpace lead={lead} />
      <p className={cn("fr:m-0 fr:text-meta", className)}>{children}</p>
    </div>
  );
}

/** A message from a member the viewer blocked. */
export function TombstoneRow({
  stale,
  kit,
}: {
  /** Blocked when it was read, and since unblocked. */
  stale: boolean | undefined;
  kit: RowKit;
}) {
  return (
    <QuietRow kit={kit} className="fr:text-text-faint fr:italic">
      {stale ? TOMBSTONE_STALE_TEXT : TOMBSTONE_TEXT}
    </QuietRow>
  );
}

/** Chapter changes in the audit log: one quiet line, as today's chat has. */
export function AuditRow({
  message,
  audit,
  kit,
}: {
  message: ChatMessage;
  audit: SystemAuditPayload;
  kit: RowKit;
}) {
  // Read so the day words move when the day turns (#8536).
  useLocalDay();
  const { phrase, detail } = auditLineText(audit);
  const actor = audit.actor_user_id ? kit.nameOf(audit.actor_user_id) : null;
  return (
    <QuietRow kit={kit} className="fr:min-w-0 fr:text-text-muted">
      <EmojiText text={actor ? `${actor} ${phrase}` : phrase} />
      {detail ? `: ${detail}` : null}
      <span className="fr:ml-2 fr:text-small fr:text-text-faint">
        {formatMessageTime(message.created_at)}
      </span>
    </QuietRow>
  );
}
