import type { ReactNode } from "react";
import { flagMark } from "@repo/chat-core/message-marks";
import { Bubble } from "@repo/ui/web/bubble";
import { ReplyBubble } from "@repo/ui/web/reply-quote";
import { cn } from "../ui/cn";
import { RowByline, RowFace } from "./row-author";
import { RowCard } from "./row-card";
import { ForwardedCopy, RowWords, SendingSpoken } from "./row-words";
import type { RowParts } from "./use-row-parts";

/**
 * Whether a message's reactions ride its bubble's lower corner, overlapping
 * it by 8 (#8029): when they come straight under its words. Under a card,
 * files or a line they sit below, as in Cozy.
 */
export function chipsRideBubble(
  {
    message,
    card,
    drawsWords,
  }: Pick<RowParts, "message" | "card" | "drawsWords">,
  offers: { albumOffer: boolean; agendaOffer: boolean },
): boolean {
  return (
    drawsWords &&
    !card &&
    !message.forwarded_from &&
    message.attachment_count === 0 &&
    !(message.link_preview && !message.is_deleted) &&
    !offers.albumOffer &&
    !offers.agendaOffer &&
    !message.gif
  );
}

/**
 * A message in Bubbles: the face's gutter, then the stack of its byline,
 * quote, bubble and card. `children` is what sits under them.
 */
export function BubbleRow({
  parts,
  startsRun,
  endsRun,
  chipsOnBubble,
  children,
}: {
  parts: RowParts;
  startsRun: boolean;
  endsRun: boolean;
  chipsOnBubble: boolean;
  children: ReactNode;
}) {
  const { own, sending, flag, quote, openQuote, drawsWords } = parts;
  return (
    <>
      {own ? null : (
        // The face's gutter is held on every row of theirs, so a stack's
        // bubbles line up; the face itself sits beside the last.
        <span
          data-slot="bubble-gutter"
          className="fr:flex fr:w-face-large fr:shrink-0 fr:items-end"
        >
          {endsRun ? <RowFace parts={parts} /> : null}
        </span>
      )}
      <div
        data-slot="bubble-stack"
        className={cn(
          "fr:@container fr:flex fr:min-w-0 fr:flex-1 fr:flex-col",
          own ? "fr:items-end" : "fr:items-start",
        )}
      >
        {startsRun ? (
          <RowByline parts={parts} flag={flag ? flagMark(flag) : null} />
        ) : null}
        {quote ? <ReplyBubble quote={quote} onOpen={openQuote} /> : null}
        {/* A bubble holds words: a card, files, a GIF and a forwarded copy
            stand bare beside it. */}
        {drawsWords ? (
          <Bubble
            own={own}
            above={!startsRun}
            below={!endsRun}
            chips={chipsOnBubble}
            sending={sending}
          >
            <RowWords parts={parts} />
          </Bubble>
        ) : null}
        <RowCard parts={parts} />
        <ForwardedCopy parts={parts} />
        <SendingSpoken sending={sending} />
        {children}
      </div>
    </>
  );
}
