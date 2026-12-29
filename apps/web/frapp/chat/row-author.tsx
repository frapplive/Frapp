import { formatTimestampFull } from "@repo/formatting";
import type { MessageMark } from "@repo/chat-core/message-marks";
import { Byline, LeadName } from "@repo/ui/web/byline";
import { SenderFace } from "@repo/ui/web/sender-face";
import type { RowParts } from "./use-row-parts";

/** Who sent it, as the shared parts take them: a press opens their card. */
function senderOf({
  author,
  flair,
  kit: { flair: season, openProfile },
}: RowParts) {
  const { name, roleColor, profileId, tag } = author;
  return {
    name,
    tint: roleColor,
    tag,
    flair: flair && season ? { candles: season.candles } : null,
    onOpen:
      profileId && openProfile
        ? (at: HTMLElement) => openProfile(profileId, at)
        : undefined,
  };
}

/** The sender's name, where it leads Compact's words. */
export function RowLead({ parts }: { parts: RowParts }) {
  return <LeadName {...senderOf(parts)} />;
}

/** The sender's name and when, over a message that starts a run. */
export function RowByline({
  parts,
  flag,
}: {
  parts: RowParts;
  flag?: MessageMark | null;
}) {
  const { message, own, time } = parts;
  return (
    <Byline
      {...senderOf(parts)}
      own={own}
      time={time}
      sentAt={message.created_at}
      sentOn={formatTimestampFull(message.created_at)}
      flag={flag}
    />
  );
}

export function RowFace({ parts }: { parts: RowParts }) {
  const { author, flair } = parts;
  return (
    <SenderFace
      name={author.name}
      src={author.src}
      tint={author.tint}
      hat={flair}
      onOpen={senderOf(parts).onOpen}
    />
  );
}
