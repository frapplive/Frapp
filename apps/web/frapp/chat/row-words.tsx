import type { ReactNode } from "react";
import { isDrawnCard } from "@repo/chat-core/message-actions";
import { MESSAGE_WORDS } from "@repo/validation";
import { EmojiText } from "@repo/ui/web/emoji";
import { MessageMarks, MessageWords } from "@repo/ui/web/message-words";
import { ForwardedCard } from "./forwarded-card";
import { MessageGifImage } from "./gif-image";
import { MessageBody } from "./message-body";
import type { RowParts } from "./use-row-parts";

/** A row's own words, or what is `said` for it, in either layout. */
export function RowWords({
  parts: { message, kit, note, said, chips, onChip, own, marks },
  sending,
  lead,
}: {
  parts: RowParts;
  /** Dimmed: in Bubbles the bubble is, not its words. */
  sending?: boolean;
  lead?: ReactNode;
}) {
  return (
    <MessageWords own={own} sending={sending} lead={lead} quiet={said !== null}>
      {said !== null ? (
        <EmojiText text={said} />
      ) : (
        <MessageBody
          content={note ?? message.content}
          chips={chips}
          onChip={onChip}
          links={kit.links}
        />
      )}
      <MessageMarks marks={marks.after} />
    </MessageWords>
  );
}

/** A forwarded copy's card (#4864). */
export function ForwardedCopy({
  parts: { message, kit },
}: {
  parts: RowParts;
}) {
  const copy = message.forwarded_from;
  if (!copy || message.is_deleted || isDrawnCard(message)) return null;
  const facts = kit.forwardOf(message);
  return facts ? (
    <ForwardedCard
      forwarded={copy}
      facts={facts}
      gif={(gif) => <MessageGifImage gif={gif} />}
    />
  ) : null;
}

/** Tells a screen reader a message is still on its way. */
export function SendingSpoken({ sending }: Pick<RowParts, "sending">) {
  return sending ? (
    <span className="fr:sr-only">{MESSAGE_WORDS.sending}</span>
  ) : null;
}
