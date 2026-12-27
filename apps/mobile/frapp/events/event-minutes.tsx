import type { EventMinutes as EventMinutesData } from "@repo/hooks/event-minutes";
import { MINUTES_PAGE_COPY } from "@repo/validation";
import { StaleMinutes } from "../minutes/minutes-editor";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { MinutesNotYet } from "./minutes-not-yet";
import {
  SuggestedTaskCard,
  type SuggestionChange,
} from "./suggested-task-card";

/**
 * The minutes' place under an event's ticket, web's `EventMinutes`
 * (`apps/web/frapp/events/event-minutes.tsx`; #7280, agreed with #7281):
 * every state of the minutes with none to read yet (none, someone else's,
 * being drafted) is `MinutesNotYet`'s (3B5, #7281), the row, the start card
 * or the drafting steps; posted minutes lead with the suggested-task card
 * for whoever may create them; the author's draft says here when someone
 * else saved it since. The minutes themselves are the page under it.
 */
export function EventMinutes({
  minutes,
  event,
  onUnsavedNotes,
  onChangeSuggestion,
  onRecord,
  startElsewhere = false,
}: {
  minutes: EventMinutesData;
  /** The event, for the start card's minutes and their day. */
  event: { id: string; name: string; start: string };
  onUnsavedNotes?: (unsaved: boolean) => void;
  /** A suggested task's Change before creating: the screen opens the form. */
  onChangeSuggestion: (change: SuggestionChange) => void;
  /** The start card's Record: the page records it in place (#8045). */
  onRecord?: (minutes: Promise<string | null>) => void;
  /** The page's Start minutes, or its recorder, starts them: no start card. */
  startElsewhere?: boolean;
}) {
  switch (minutes.status) {
    case "error":
      return (
        <ErrorCard
          title={MINUTES_PAGE_COPY.cantLoad}
          error={minutes.error}
          retrying={minutes.retrying}
          onRetry={minutes.retry}
        />
      );
    case "posted":
      return (
        <SuggestedTaskCard
          meeting={minutes.meeting}
          onChangeFirst={onChangeSuggestion}
        />
      );
    case "draft":
      return <StaleMinutes editor={minutes.editor} />;
    default:
      return (
        <MinutesNotYet
          eventId={event.id}
          eventName={event.name}
          eventStart={event.start}
          onUnsavedNotes={onUnsavedNotes}
          onRecord={onRecord}
          startElsewhere={startElsewhere}
        />
      );
  }
}
