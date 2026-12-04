"use client";

import type { DrawnCard } from "@repo/chat-core/card-lines";
import type { ChatMessage } from "@repo/chat-core/types";
import { EventCard } from "./event-card";
import type { RowKit } from "./row-kit";
import { PollCard } from "./poll-card";
import { TaskCard } from "./task-card";

/**
 * The card a message draws in its row (R6Cards) in place of its words: an
 * event, a poll or a task (`readDrawnCard`). Every other card kind, and one
 * of these whose payload doesn't read, keeps its one line (`Words`).
 */
export function MessageCard({
  message,
  card,
  kit,
}: {
  message: ChatMessage;
  card: DrawnCard;
  kit: RowKit;
}) {
  switch (card.kind) {
    case "event":
      return <EventCard payload={card.payload} kit={kit} />;
    case "poll":
      return <PollCard message={message} payload={card.payload} kit={kit} />;
    case "task":
      return (
        <TaskCard
          payload={card.payload}
          confirmed={message._status === "confirmed"}
          kit={kit}
        />
      );
  }
}
