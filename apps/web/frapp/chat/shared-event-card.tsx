"use client";

import { statusOf } from "@repo/api-sdk";
import type { SharedRecordPayload } from "@repo/chat-core/card-lines";
import { eventPayloadOf } from "@repo/chat-core/cards";
import { sharedRecordShown, useEvent, useRecordMention } from "@repo/hooks";
import { RECORD_MENTION_REMOVED_LABELS } from "@repo/validation";
import { cn } from "../ui/cn";
import { CardLine, CardShell } from "../ui/message-card";
import { S } from "../ui/symbol";
import { EventCard } from "./event-card";
import type { RowKit } from "./row-kit";

/**
 * An event that leaves people out, sent to a conversation (#8279; the
 * concept Paul approved 2026-12-19). The message carries only the event's
 * address, so each reader draws the card from their own read: one the event
 * shows itself to gets the whole event card, drawn from the event as it is
 * now; anyone else gets a lock and "Private event", and never its name,
 * day, place or points, since the resolve and the event read both answer
 * only a reader it invites. "Removed event" once it is gone.
 */
export function SharedEventCard({
  payload,
  kit,
}: {
  payload: SharedRecordPayload;
  kit: RowKit;
}) {
  const read = useRecordMention({ kind: "event", id: payload.record_id });
  const shown = sharedRecordShown("event", read.data);
  const live = useEvent(shown.state === "ok" ? payload.record_id : "");
  const event = live.data
    ? eventPayloadOf({ ...live.data, event_id: payload.record_id })
    : null;
  if (shown.state === "ok" && event) {
    return <EventCard payload={event} kit={kit} />;
  }
  // Deleted between the two reads: the event read's 404 says so.
  const gone = shown.state === "ok" && statusOf(live.error) === 404;
  const state = gone
    ? "removed"
    : shown.state === "ok"
      ? "loading"
      : shown.state;
  const title = gone ? RECORD_MENTION_REMOVED_LABELS.event : shown.title;
  const Mark = state === "hidden" ? S.lock : S.event;
  return (
    <CardShell>
      <div
        data-shared-event={state}
        className="fr:flex fr:items-start fr:gap-2.5"
      >
        <Mark
          aria-hidden="true"
          className="fr:mt-0.5 fr:size-icon fr:shrink-0 fr:text-text-muted"
        />
        <div className="fr:min-w-0 fr:flex-1">
          <p
            className={cn(
              "fr:m-0 fr:text-body fr:font-semibold",
              state === "loading" ? "fr:text-text-faint" : "fr:text-text-muted",
            )}
          >
            {title}
          </p>
          {state === "hidden" && shown.line ? (
            <CardLine>{shown.line}</CardLine>
          ) : null}
        </div>
      </div>
    </CardShell>
  );
}
