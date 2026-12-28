import type { ReactNode } from "react";
import type { ChatDensity } from "@repo/chat-core/density";
import { formatTimeOfDay, formatTimestampFull } from "@repo/formatting";
import { SentTime } from "@repo/ui/web/byline";
import { MessageLead, QuotedMessage } from "@repo/ui/web/message-frame";
import { RowByline, RowFace, RowLead } from "./row-author";
import { RowCard } from "./row-card";
import { ForwardedCopy, RowWords, SendingSpoken } from "./row-words";
import type { RowParts } from "./use-row-parts";

/**
 * A message in Cozy (the face, then the name line, then the words) or in
 * Compact (the time in a gutter, and the name leading the words). `children`
 * is what sits under the words.
 */
export function LineRow({
  parts,
  lead,
  startsRun,
  children,
}: {
  parts: RowParts;
  lead: Exclude<ChatDensity, "bubbles">;
  startsRun: boolean;
  children: ReactNode;
}) {
  const { message, quote, openQuote, sending, drawsWords } = parts;
  const compact = lead === "compact";
  const name = compact && startsRun ? <RowLead parts={parts} /> : null;
  const line = (
    <>
      <MessageLead density={lead} follows={compact && !startsRun}>
        {compact ? (
          <SentTime
            time={formatTimeOfDay(message.created_at)}
            sentAt={message.created_at}
            sentOn={formatTimestampFull(message.created_at)}
            gutter
          />
        ) : startsRun ? (
          <RowFace parts={parts} />
        ) : null}
      </MessageLead>
      <div className="fr:min-w-0 fr:flex-1">
        {startsRun && !compact ? <RowByline parts={parts} /> : null}
        {/* With no words for it to lead, the name takes a line of its own. */}
        {drawsWords ? (
          <RowWords parts={parts} sending={sending} lead={name} />
        ) : (
          name
        )}
        <RowCard parts={parts} />
        <ForwardedCopy parts={parts} />
        <SendingSpoken sending={sending} />
        {children}
      </div>
    </>
  );
  return quote ? (
    <QuotedMessage density={lead} quote={quote} onOpen={openQuote}>
      {line}
    </QuotedMessage>
  ) : (
    line
  );
}
