import type { DrawnCard } from "@repo/chat-core/card-lines";
import type { ChatMessage } from "@repo/chat-core/types";
import { AnnouncementCard } from "./announcement-card";
import { AskAnswerCard } from "./ask-answer-card";
import { DocumentCard } from "./document-card";
import { EventCard } from "./event-card";
import { FindTimeCard } from "./find-time-card";
import { FormCard } from "./form-card";
import { HoursCard } from "./hours-card";
import type { ChipPress } from "./message-body";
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
 * The card a message draws in its row (R6Cards) in place of its words, as
 * on web: an event, a poll, a task or posted minutes, and the kinds today's
 * chat draws as cards (#7590): a sign-up, a Find a time, a form, a posted
 * Frapp answer, a points change, logged hours, a role picker, a rush
 * candidate and an announcement (`readDrawnCard`); a document sent with Send
 * in chat (#8187); and an event that leaves people out, drawn from each
 * reader's own read (#8279), as the day's sign-ups are (#5985). Every other
 * kind, and one of these whose payload doesn't read, keeps its one line. A note
 * typed with a card is drawn above it by the row (`drawnCardNote`).
 */
export function MessageCard({
  message,
  card,
  kit,
  onChip = null,
  onHold,
}: {
  message: ChatMessage;
  card: DrawnCard;
  kit: RowKit;
  /**
   * The row's `@` chip press (its member's page, and the row's sheet on a
   * hold), for the cards that draw a message's words: an announcement.
   */
  onChip?: ChipPress | null;
  /**
   * The row's press and hold, for a card its reader presses, whole or by its
   * rows: a hold on one still opens the message's sheet.
   */
  onHold?: () => void;
}) {
  const confirmed = message._status === "confirmed";
  switch (card.kind) {
    case "event":
      return <EventCard payload={card.payload} onHold={onHold} />;
    case "poll":
      return <PollCard message={message} payload={card.payload} kit={kit} />;
    case "task":
      return (
        <TaskCard
          payload={card.payload}
          confirmed={confirmed}
          kit={kit}
          onHold={onHold}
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
      return <RolePickerCard payload={card.payload} confirmed={confirmed} />;
    case "rush":
      return <RushCard payload={card.payload} />;
    case "rush_signups":
      return (
        <RushSignupsCard
          messageId={message.id}
          payload={card.payload}
          onHold={onHold}
        />
      );
    case "announcement":
      return (
        <AnnouncementCard
          message={message}
          body={card.payload.body}
          onChip={onChip}
        />
      );
    case "document":
      return <DocumentCard payload={card.payload} />;
    case "shared_event":
      return <SharedEventCard payload={card.payload} onHold={onHold} />;
  }
}
