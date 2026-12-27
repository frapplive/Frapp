"use client";

import { MORE_CARD_WORDS } from "@repo/validation";

import { pointsChange } from "@repo/chat-core/cards";
import type { PointsPayload } from "@repo/chat-core/integrations/payloads";
import { ChatCard } from "@repo/ui/web/chat-card";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { CardLine, CardType } from "../ui/message-card";

/**
 * A points change posted in a conversation (#7590): "Sam granted +5 points
 * to Jordan", a grant in green and a fine in red, then the reason. A record
 * of one ledger entry, never edited (a correction is a new entry), so it
 * offers nothing. The sentence's words are `pointsChange` in
 * `@repo/chat-core/cards`, shared with today's cards and the phone.
 */
export function PointsCard({ payload }: { payload: PointsPayload }) {
  const change = pointsChange(payload);
  const reason = payload.reason.trim();
  return (
    <ChatCard>
      <CardType>{MORE_CARD_WORDS.points}</CardType>
      <p className="fr:m-0 fr:text-body fr:break-words fr:text-text-muted">
        <span className="fr:font-semibold fr:text-text">
          <EmojiText text={payload.actor_name} />
        </span>{" "}
        {change.verb}{" "}
        <span
          className={cn(
            "fr:font-semibold",
            change.fine ? "fr:text-bad" : "fr:text-ok",
          )}
        >
          {change.amount}
        </span>{" "}
        {change.preposition}{" "}
        <span className="fr:font-semibold fr:text-text">
          <EmojiText text={payload.recipient_name} />
        </span>
      </p>
      {reason ? (
        <CardLine className="fr:mt-1 fr:whitespace-pre-wrap fr:break-words">
          &ldquo;
          <EmojiText text={payload.reason} />
          &rdquo;
        </CardLine>
      ) : null}
    </ChatCard>
  );
}
