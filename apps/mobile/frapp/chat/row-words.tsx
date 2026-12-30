import type { ReactNode } from "react";
import { emojiText } from "@repo/ui/phone/emoji";
import { MessageMarks, MessageWords } from "@repo/ui/phone/message-words";
import { MessageBody } from "./message-body";
import type { RowParts } from "./use-row-parts";

/** A row's own words, or what is `said` for it, and what marks them. */
export function RowWords({
  parts: { parsed, said, onChip, own, marks, kit },
  sending,
  lead,
}: {
  parts: RowParts;
  /** Dimmed: in Bubbles the bubble is, not its words. */
  sending?: boolean;
  /** Compact, where a run starts: the time and name. */
  lead?: ReactNode;
}) {
  return (
    <MessageWords own={own} sending={sending} quiet={!parsed} lead={lead}>
      {parsed ? (
        <MessageBody
          parsed={parsed}
          led={!!lead}
          trailed={marks.after.length > 0}
          onChip={onChip}
          links={kit.links ?? true}
        />
      ) : (
        said && emojiText(said, "body")
      )}
      <MessageMarks marks={marks.after} />
    </MessageWords>
  );
}
