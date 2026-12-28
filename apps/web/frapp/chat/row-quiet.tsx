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
import { AuditLine } from "@repo/ui/web/audit-line";
import { MessageWords } from "@repo/ui/web/message-words";
import type { RowKit } from "./row-kit";
import {
  LEAD_GAP_CLASS,
  leadOf,
  LeadSpace,
  ROW_CLASS,
  ROW_INSET_CLASS,
} from "./row-lead";

/** A row that is one quiet line, set to the words' edge in every density. */
function QuietRow({ kit, children }: { kit: RowKit; children: ReactNode }) {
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
      <div className="fr:min-w-0 fr:flex-1">{children}</div>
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
    <QuietRow kit={kit}>
      <MessageWords quiet>
        {stale ? TOMBSTONE_STALE_TEXT : TOMBSTONE_TEXT}
      </MessageWords>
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
    <QuietRow kit={kit}>
      <AuditLine
        says={actor ? `${actor} ${phrase}` : phrase}
        detail={detail}
        asides={[formatMessageTime(message.created_at)]}
      />
    </QuietRow>
  );
}
