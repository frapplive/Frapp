"use client";

import type { ChatMessage } from "@repo/chat-core/types";
import { useNowDate } from "@repo/hooks/use-now";
import {
  agendaItemOfMessage,
  agendaOfferFor,
  CHANNEL_MEETING_WORDS,
  dismissAgendaOffer,
  useDismissedAgendaOffers,
  type ChannelMeetingEvent,
} from "@repo/hooks/channel-meeting";
import { Button } from "../ui/button";
import { IconButton } from "../ui/icon-button";
import { LinkButton } from "../ui/section-header";
import { S } from "../ui/symbol";

/**
 * The line under a message about the channel's next meeting (#7689). No
 * board draws it; it is the album offer's line (`album-offer.tsx`): one
 * quiet button at the conversation's density, with a close.
 *
 * Under your own message that reads as meeting business it offers the
 * agenda ("Add to tomorrow's agenda"). It is never automatic and never
 * comes back once closed. Once a message is on the agenda, whoever reads it
 * sees "On tomorrow's agenda", which opens the meeting beside the chat.
 * Rover and Gmail offer the next step under what you just sent the same
 * way, as one line you can ignore.
 */
type AgendaOfferKit = {
  state: "offer" | "added";
  /** "Add to tomorrow's agenda", or "On tomorrow's agenda". */
  label: string;
  /** The add is on its way. */
  pending: boolean;
  onAdd: () => void;
  onDismiss: () => void;
  /** Opens the meeting beside the chat. */
  onOpen: () => void;
};

function AgendaOfferLine({ offer }: { offer: AgendaOfferKit }) {
  if (offer.state === "added") {
    return (
      <div className="fr:mt-1.5 fr:flex fr:items-center fr:gap-1.5 fr:text-text-muted">
        <S.check aria-hidden="true" className="fr:size-icon-small fr:text-ok" />
        <LinkButton
          track="agenda-offer: offer label"
          size="meta"
          onClick={offer.onOpen}
        >
          {offer.label}
        </LinkButton>
      </div>
    );
  }
  return (
    <div className="fr:mt-1.5 fr:flex fr:flex-wrap fr:items-center fr:gap-2">
      <Button
        track="agenda-offer: offer label"
        size="small"
        variant="quiet"
        pending={offer.pending}
        onClick={offer.onAdd}
      >
        {offer.label}
      </Button>
      <IconButton
        size="small"
        label={CHANNEL_MEETING_WORDS.offerDismiss}
        onClick={offer.onDismiss}
      >
        <S.close aria-hidden="true" />
      </IconButton>
    </div>
  );
}

const NEVER_DISMISSED = () => false;

/**
 * Whether a row can currently show an agenda offer or is already on the
 * meeting agenda. Used to mount `MessageAgendaOffer` (and its 30s clock
 * subscription) only on the rows that need it.
 */
export function mayShowAgendaOffer(
  message: ChatMessage,
  meeting: ChannelMeetingEvent | null,
  viewerId: string | null,
): boolean {
  if (!meeting || message.is_deleted) return false;
  if (agendaItemOfMessage(meeting, message.id)) return true;
  return (
    agendaOfferFor(message, {
      meeting,
      viewerId,
      now: new Date(),
      dismissed: NEVER_DISMISSED,
    }) !== null
  );
}

/**
 * Isolates the 30-second clock (`useNowDate`) and dismissed-offer state to
 * rows eligible for an agenda offer or already on the meeting agenda, so
 * unrelated message rows never re-render on 30-second meeting ticks.
 */
export function MessageAgendaOffer({
  message,
  viewerId,
  meeting,
  pending,
  onAdd,
  onOpen,
}: {
  message: ChatMessage;
  viewerId: string | null;
  meeting: ChannelMeetingEvent;
  pending: boolean;
  onAdd: (message: ChatMessage) => void;
  onOpen: () => void;
}) {
  const now = useNowDate();
  const dismissed = useDismissedAgendaOffers();
  const offer = agendaOfferFor(message, {
    meeting,
    viewerId,
    now,
    dismissed,
  });
  if (!offer) return null;
  return (
    <AgendaOfferLine
      offer={{
        ...offer,
        pending,
        onAdd: () => onAdd(message),
        onDismiss: () => dismissAgendaOffer(message.id),
        onOpen,
      }}
    />
  );
}
