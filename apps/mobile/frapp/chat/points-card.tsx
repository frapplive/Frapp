import { MORE_CARD_WORDS } from "@repo/validation";
import { type PointsPayload, pointsSentence } from "@repo/chat-core/cards";
import {
  CardQuote,
  CardSentence,
  CardType,
  ChatCard,
} from "@repo/ui/phone/chat-card";

/**
 * A points change in a conversation (`kind: "points"`, #3383), today's phone
 * card in the new look (R6Cards): who granted or deducted how many points
 * from whom, and why. A read-only record the server posts after the ledger
 * write commits; a correction is a new entry, never an edit. The names are
 * the snapshot taken at that write, so a member who has since left still
 * reads by name. The sentence is `pointsSentence` (`@repo/chat-core/cards`),
 * the words every surface uses: a grant in the good colour, a deduction in
 * the bad one with the typographic minus.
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
