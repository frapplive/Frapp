import {
  TOMBSTONE_STALE_TEXT,
  TOMBSTONE_TEXT,
} from "@repo/chat-core/block-copy";
import { MessageFrame, MessageLead } from "@repo/ui/web/message-frame";
import { MessageWords } from "@repo/ui/web/message-words";
import { densityOf, type RowKit } from "./row-kit";

/** A message from a member the viewer blocked, at the words' edge. */
export function TombstoneRow({
  stale,
  kit,
}: {
  /** Blocked when it was read, and since unblocked. */
  stale: boolean | undefined;
  kit: RowKit;
}) {
  return (
    <MessageFrame density={densityOf(kit)} quiet still>
      <MessageLead density={densityOf(kit)} quiet />
      <div className="fr:min-w-0 fr:flex-1">
        <MessageWords quiet>
          {stale ? TOMBSTONE_STALE_TEXT : TOMBSTONE_TEXT}
        </MessageWords>
      </div>
    </MessageFrame>
  );
}
