import { useRouter } from "expo-router";
import { type HoursPayload, hoursSentence } from "@repo/chat-core/cards";
import { serviceEntryState, usePermissionList } from "@repo/hooks";
import {
  cardOffersReview,
  SERVICE_REVIEW_WORDS,
} from "@repo/hooks/points-tools";
import { asRoute } from "@/lib/href";
import { serviceReviewPath } from "../shell/places";
import { LinkButton } from "@repo/ui/phone/link-button";
import { useCardServiceEntry } from "@repo/hooks/card-service-entry";
import { MORE_CARD_WORDS } from "@repo/validation";
import {
  CardButtons,
  CardQuote,
  CardSentence,
  CardType,
  ChatCard,
} from "@repo/ui/phone/chat-card";
import type { RowKit } from "./row-kit";

/**
 * Service hours logged in a conversation (`kind: "hours"`, #3383), today's
 * phone card in the new look (R6Cards): who logged how long on which day,
 * and what for. A record the server posts after the entry commits; an
 * approver's card for an entry still waiting carries Review, which opens
 * Settings › Points and hours › Waiting for review (#7897), as web's.
 *
 * The type line carries the entry's live review status, or nothing: the
 * message is a snapshot whose status is Pending forever, so the card reads
 * the entry back (`useServiceEntry`), only where the viewer may
 * (`canReadCardServiceEntry`, the rule today's cards share), and words it
 * as they do (`serviceEntryState`).
 */
export function HoursCard({
  payload,
  kit,
}: {
  payload: HoursPayload;
  kit: RowKit;
}) {
  const live = useCardServiceEntry(
    payload.entry_id,
    payload.user_id,
    kit.viewerId,
  );

  return (
    <ChatCard>
      <CardType state={live && serviceEntryState(live.status)}>
        {MORE_CARD_WORDS.hours}
      </CardType>
      <CardSentence says={hoursSentence(payload)} />
      <CardQuote text={payload.description} />
      {live?.status === "PENDING" && payload.user_id !== kit.viewerId ? (
        <ReviewLink loggedBy={payload.user_id} viewerId={kit.viewerId} />
      ) : null}
    </ChatCard>
  );
}

/** Review, for an approver: mounted only on a pending entry of someone else's. */
function ReviewLink({
  loggedBy,
  viewerId,
}: {
  loggedBy: string;
  viewerId: string | null;
}) {
  const router = useRouter();
  const permissions = usePermissionList();
  if (!cardOffersReview("PENDING", loggedBy, viewerId, permissions)) {
    return null;
  }
  return (
    <CardButtons>
      <LinkButton
        label={SERVICE_REVIEW_WORDS.review}
        onPress={() => router.push(asRoute(serviceReviewPath()))}
      />
    </CardButtons>
  );
}
