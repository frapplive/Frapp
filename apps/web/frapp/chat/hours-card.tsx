"use client";

import { hoursSentence } from "@repo/chat-core/cards";
import type { HoursPayload } from "@repo/chat-core/integrations/payloads";
import { serviceEntryState, usePermissionList } from "@repo/hooks";
import {
  cardOffersReview,
  SERVICE_REVIEW_WORDS,
} from "@repo/hooks/points-tools";
import { serviceReviewWebPath } from "@repo/hooks/settings-pages";
import { useCardServiceEntry } from "@repo/hooks/card-service-entry";
import { MORE_CARD_WORDS } from "@repo/validation";
import {
  CardButtons,
  CardQuote,
  CardSentence,
  CardType,
  ChatCard,
} from "@repo/ui/web/chat-card";
import type { RowKit } from "./row-kit";
import { WordLink } from "@repo/ui/web/link-button";

/**
 * Service hours logged, posted in a conversation (#7590): "Sam logged 2
 * hours on Nov 14", then what for. Its review status is on the type line
 * ("Service hours · Approved"), as a task's is, from the entry as it is
 * now and never from the posted snapshot, whose status is Pending forever.
 * Only someone who may read the entry asks for it
 * (`canReadCardServiceEntry` in `@repo/hooks`, today's card's rule);
 * everyone else, and every card before its read is in, has no status.
 * An approver's card for an entry still waiting carries Review, which opens
 * Settings › Points and hours › Waiting for review (#7897).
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
  const permissions = usePermissionList();
  if (!cardOffersReview("PENDING", loggedBy, viewerId, permissions)) {
    return null;
  }
  return (
    <CardButtons>
      <WordLink
        label={SERVICE_REVIEW_WORDS.review}
        href={serviceReviewWebPath()}
      />
    </CardButtons>
  );
}
