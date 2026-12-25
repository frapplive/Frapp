"use client";

import type { SharedRecordPayload } from "@repo/chat-core/card-lines";
import { useSharedEvent } from "@repo/hooks/shared-event";
import { ChatCard } from "@repo/ui/web/chat-card";
import { cn } from "../ui/cn";
import { CardLine } from "../ui/message-card";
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
  const shown = useSharedEvent(payload.record_id);
  if (shown.event) return <EventCard payload={shown.event} kit={kit} />;
  const Mark = shown.state === "hidden" ? S.lock : S.event;
  return (
    <ChatCard>
      <div
        data-shared-event={shown.state}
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
              shown.state === "loading"
                ? "fr:text-text-faint"
                : "fr:text-text-muted",
            )}
          >
            {shown.title}
          </p>
          {shown.line ? <CardLine>{shown.line}</CardLine> : null}
        </div>
      </div>
    </ChatCard>
  );
}
