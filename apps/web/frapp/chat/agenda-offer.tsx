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
import { MessageLine } from "@repo/ui/web/message-line";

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
 * The line under a message about the channel's next meeting (#7689). Under
 * your own that reads as meeting business it offers the agenda ("Add to
 * tomorrow's agenda"), never by itself, and never again once closed. Under one
 * that is on the agenda, whoever reads it sees "On tomorrow's agenda", which
 * opens the meeting beside the chat. Gmail offers the next step under what you
 * just sent the same way, as one line you can ignore.
 *
 * It holds the 30-second clock and what was dismissed, so rows with no offer
 * don't draw again with it.
 */
export function MessageAgendaOffer({
  message,
  viewerId,
  meeting,
  pending,
  own,
  onAdd,
  onOpen,
}: {
  message: ChatMessage;
  viewerId: string | null;
  meeting: ChannelMeetingEvent;
  /** The add is on its way. */
  pending: boolean;
  /** Under the viewer's own bubble. */
  own: boolean;
  onAdd: (message: ChatMessage) => void;
  /** Opens the meeting beside the chat. */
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
  const { label } = offer;
  const track = "agenda-offer: offer label";
  return offer.state === "added" ? (
    <MessageLine
      symbol="check"
      symbolInk="good"
      actions={[{ label, track, onPress: onOpen }]}
      own={own}
    />
  ) : (
    <MessageLine
      actions={[{ label, track, pending, onPress: () => onAdd(message) }]}
      dismiss={{
        label: CHANNEL_MEETING_WORDS.offerDismiss,
        onPress: () => dismissAgendaOffer(message.id),
      }}
      own={own}
    />
  );
}
