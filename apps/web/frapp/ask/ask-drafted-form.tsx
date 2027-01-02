"use client";

import {
  EVENT_FORM_LABELS,
  eventFormDraftOfProposal,
} from "@repo/chat-core/event-form";
import { useAskDrafted } from "@repo/hooks";
import { useAskEventPoints } from "@repo/hooks/use-ask-card-views";
import { ACT_COPY } from "@repo/validation";
import { EditEventPane, NewEventPane } from "../events/event-form";
import { OpeningForm, useLeaveUnopened } from "../shell/opening-form";
import { useAddress } from "../shell/use-address";
import { AskAgendaForm } from "./ask-agenda-form";

/**
 * What a card of Frapp Intelligence's drafted, opened by its Edit in a form
 * of its own: a new event here, and a change to one below. The answer stays
 * beside it, and saving the form is the card's confirm. What was typed is
 * kept with the card, so its Edit opens on it again. Nobody else can read a
 * draft, so only who asked for it gets this far.
 */
export function AskNewEventForm({
  suggestionId,
  onCreated,
}: {
  suggestionId: string;
  onCreated: (eventId: string | null) => void;
}) {
  const { finish } = useAddress();
  const { suggestion, cant, done } = useAskDrafted(suggestionId);
  // Given on the card before Edit was pressed.
  const [points] = useAskEventPoints(suggestionId);
  const event = suggestion?.new_event;
  useLeaveUnopened(cant ?? (suggestion && !event ? ACT_COPY.gone : null));
  if (!event) return <OpeningForm heading={EVENT_FORM_LABELS.newTitle} />;
  return (
    <NewEventPane
      template={{
        key: `ask:${suggestionId}`,
        draft: eventFormDraftOfProposal(event, points),
        channelId: null,
        // No conversation: nothing is posted, so nothing is tracked.
        track: () => {
          throw new Error("A drafted event posts no card.");
        },
      }}
      onClose={() => finish()}
      onCreated={(eventId) => {
        onCreated(eventId);
        done(eventId);
      }}
    />
  );
}

/** A drafted change to an event, or items for its agenda. */
export function AskEditForm({
  suggestionId,
  eventId,
}: {
  suggestionId: string;
  eventId: string;
}) {
  const { finish } = useAddress();
  const { suggestion, cant, done } = useAskDrafted(suggestionId);
  const change = suggestion?.event_change;
  const agenda = suggestion?.agenda_items;
  useLeaveUnopened(
    cant ?? (suggestion && !change && !agenda ? ACT_COPY.gone : null),
  );
  if (agenda) {
    return (
      <AskAgendaForm
        suggestionId={suggestionId}
        agenda={agenda}
        eventId={eventId}
        onAdded={(id) => {
          finish();
          done(id);
        }}
      />
    );
  }
  if (!change) return <OpeningForm heading={EVENT_FORM_LABELS.editTitle} />;
  return (
    <EditEventPane
      eventId={eventId}
      drafted={{ key: `ask:${suggestionId}`, changes: change.changes }}
      onClose={() => finish()}
      // A series save can rebuild the meeting on screen with a new id.
      onSaved={(rebuilt) => {
        finish({ opener: rebuilt ? "event" : undefined });
        done(eventId);
      }}
    />
  );
}
