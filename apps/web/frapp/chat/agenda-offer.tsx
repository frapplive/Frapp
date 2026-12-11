"use client";

import { Check, X } from "lucide-react";
import { CHANNEL_MEETING_WORDS } from "@repo/hooks/channel-meeting";
import { Button } from "../ui/button";
import { IconButton } from "../ui/icon-button";
import { LinkButton } from "../ui/section-header";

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
export type AgendaOfferKit = {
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

export function AgendaOfferLine({ offer }: { offer: AgendaOfferKit }) {
  if (offer.state === "added") {
    return (
      <div className="fr:mt-1.5 fr:flex fr:items-center fr:gap-1.5 fr:text-text-muted">
        <Check aria-hidden="true" className="fr:size-icon-small fr:text-ok" />
        <LinkButton size="meta" onClick={offer.onOpen}>
          {offer.label}
        </LinkButton>
      </div>
    );
  }
  return (
    <div className="fr:mt-1.5 fr:flex fr:flex-wrap fr:items-center fr:gap-2">
      <Button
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
        <X aria-hidden="true" />
      </IconButton>
    </div>
  );
}
