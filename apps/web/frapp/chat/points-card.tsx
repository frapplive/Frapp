"use client";

import { MORE_CARD_WORDS } from "@repo/validation";

import { pointsSentence } from "@repo/chat-core/cards";
import type { PointsPayload } from "@repo/chat-core/integrations/payloads";
import {
  CardQuote,
  CardSentence,
  CardType,
  ChatCard,
} from "@repo/ui/web/chat-card";

/**
 * A points change posted in a conversation (#7590): "Sam granted +5 points
 * to Jordan", a grant in green and a fine in red, then the reason. A record
 * of one ledger entry, never edited (a correction is a new entry), so it
 * offers nothing. The sentence's words are `pointsSentence` in
 * `@repo/chat-core/cards`, shared with today's cards and the phone.
 */
export function PointsCard({ payload }: { payload: PointsPayload }) {
  return (
    <ChatCard>
      <CardType>{MORE_CARD_WORDS.points}</CardType>
      <CardSentence says={pointsSentence(payload)} />
      <CardQuote text={payload.reason} />
    </ChatCard>
  );
}
