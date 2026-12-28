import type { SharedRecordPayload } from "@repo/chat-core/card-lines";
import { useSharedEvent } from "@repo/hooks/shared-event";
import { CardThing } from "@repo/ui/phone/chat-card";
import { EventCard } from "./event-card";

/**
 * An event that leaves people out, sent to a conversation (#8279; the
 * concept Paul approved 2026-12-19), web's `SharedEventCard` on the phone.
 * The message carries only the event's address, so each reader draws the
 * card from their own read: one the event shows itself to gets the whole
 * event card, drawn from the event as it is now; anyone else gets a lock
 * and "Private event", and never its name, day, place or points. "Removed
 * event" once it is gone.
 */
export function SharedEventCard({
  payload,
  onHold,
}: {
  payload: SharedRecordPayload;
  onHold?: () => void;
}) {
  const shown = useSharedEvent(payload.record_id);
  if (shown.event) return <EventCard payload={shown.event} onHold={onHold} />;
  return (
    <CardThing
      symbol={shown.state === "hidden" ? "lock" : "event"}
      read={shown.state}
      title={shown.title}
      line={shown.line}
    />
  );
}
