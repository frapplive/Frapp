"use client";

import type { DrawnCard } from "@repo/chat-core/card-lines";
import type { ChatMessage } from "@repo/chat-core/types";
import { AnnouncementCard } from "./announcement-card";
import { AskAnswerCard } from "./ask-answer-card";
import { DocumentCard } from "./document-card";
import { EventCard } from "./event-card";
import { FindTimeCard } from "./find-time-card";
import { FormCard } from "./form-card";
import { HoursCard } from "./hours-card";
import { MinutesCard } from "./minutes-card";
import { PointsCard } from "./points-card";
import type { RowKit } from "./row-kit";
import { PollCard } from "./poll-card";
import { RolePickerCard } from "./role-picker-card";
import { RushCard } from "./rush-card";
import { RushSignupsCard } from "./rush-signups-card";
import { SharedEventCard } from "./shared-event-card";
import { SignupCard } from "./signup-card";
import { TaskCard } from "./task-card";

/**
 * The card a message draws in its row (R6Cards) in place of its words
 * (`readDrawnCard`): an event, a poll, a task, posted minutes sent to the
 * channel (#7285), and the kinds today's chat draws as cards (#7590): a
 * sign-up, Find a time, a form, a posted Frapp Intelligence answer, a
 * points change, logged service hours, a role picker, a recruitment
 * candidate and an announcement; a document sent with Send in chat
 * (#8187); and an event that leaves people out, sent as its address, and
 * the day's recruitment sign-ups, each drawn from the reader's own read
 * (#8279, #5985). A kind no card draws (dues, loading, the audit log's own
 * line), and one whose payload doesn't read, keeps its one line (`Words`). Minutes draw the note their sender typed above the card;
 * the row does that (`minutesCardNote`).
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
    case "minutes":
      return <MinutesCard payload={card.payload} />;
    case "signup":
      return <SignupCard message={message} payload={card.payload} kit={kit} />;
    case "find_time":
      return (
        <FindTimeCard message={message} payload={card.payload} kit={kit} />
      );
    case "form":
      return <FormCard message={message} payload={card.payload} kit={kit} />;
    case "ask_answer":
      return (
        <AskAnswerCard message={message} posted={card.payload} kit={kit} />
      );
    case "points":
      return <PointsCard payload={card.payload} />;
    case "hours":
      return <HoursCard payload={card.payload} kit={kit} />;
    case "role_picker":
      return <RolePickerCard message={message} payload={card.payload} />;
    case "rush":
      return <RushCard message={message} payload={card.payload} />;
    case "rush_signups":
      return <RushSignupsCard payload={card.payload} />;
    case "announcement":
      return <AnnouncementCard message={message} body={card.payload.body} />;
    case "document":
      return <DocumentCard payload={card.payload} />;
    case "shared_event":
      return <SharedEventCard payload={card.payload} kit={kit} />;
  }
}
