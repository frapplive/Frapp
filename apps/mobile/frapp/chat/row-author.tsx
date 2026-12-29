import { useEffect } from "react";
import { flagMark } from "@repo/chat-core/message-marks";
import { formatTimeOfDay } from "@repo/formatting";
import { Byline, LeadName } from "@repo/ui/phone/byline";
import { SenderFace } from "@repo/ui/phone/sender-face";
import type { RowParts } from "./use-row-parts";

/** Tells the conversation the name this row draws, while it draws one. */
function useNameDrawn({ message, kit, quiet, author }: RowParts, on = true) {
  const { nameDrawn } = kit;
  const { id: messageId } = message;
  const { name: drawn } = author;
  useEffect(
    () =>
      quiet || !on
        ? undefined
        : nameDrawn?.({ on: "message", messageId, drawn }),
    [nameDrawn, quiet, on, messageId, drawn],
  );
}

/** Who sent it, as the shared parts take them: a tap opens their page. */
function senderOf({ author, flair, kit, openAuthor, menu }: RowParts) {
  return {
    name: author.name,
    tint: author.roleColor,
    tag: author.tag,
    flair: flair ? { candles: kit.flair.candles } : null,
    onOpen: openAuthor,
    onHold: menu.hold,
  };
}

/** When it was sent and the sender's name, where they lead Compact's words. */
export function RowLead({ parts }: { parts: RowParts }) {
  useNameDrawn(parts);
  return (
    <LeadName
      {...senderOf(parts)}
      time={formatTimeOfDay(parts.message.created_at)}
    />
  );
}

/** The sender's name and when, over a message that starts a run. */
export function RowByline({ parts }: { parts: RowParts }) {
  const { inTurn, own, time, kit, flag } = parts;
  useNameDrawn(parts, !own);
  return (
    <Byline
      {...senderOf(parts)}
      own={own}
      time={time}
      flag={flag && kit.density === "bubbles" ? flagMark(flag) : null}
      // `RowSpoken` says it where the row is read in turn.
      hidden={inTurn}
    />
  );
}

export function RowFace({ parts }: { parts: RowParts }) {
  const { author, flair, openAuthor, menu } = parts;
  return (
    <SenderFace
      name={author.name}
      src={author.src}
      tint={author.tint}
      hat={flair}
      onOpen={openAuthor}
      onHold={menu.hold}
    />
  );
}
