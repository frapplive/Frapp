"use client";

import type { EventMinutes as EventMinutesData } from "@repo/hooks/event-minutes";
import { MINUTES_PAGE_COPY } from "@repo/validation";
import { StaleMinutes } from "../minutes/minutes-editor";
import { ErrorCard } from "@repo/ui/web/error-card";
import { MinutesNotYet, type MinutesEvent } from "./minutes-not-yet";
import {
  SuggestedTaskCard,
  type SuggestionOpening,
} from "./suggested-task-card";

/**
 * The minutes' place under an event's ticket (#7280, agreed with #7281): the
 * row or the start card `minutes-not-yet.tsx` draws while there are none to
 * read (3B5, #7281), and posted minutes' suggested-task card for whoever may
 * create them; the author's draft says here when someone else saved it
 * since. The minutes themselves are the page under it.
 */
export function EventMinutes({
  minutes,
  event,
  onChangeSuggestion,
  startElsewhere = false,
  recordingComing = false,
  onRecord,
}: {
  minutes: EventMinutesData;
  event: MinutesEvent;
  /** A suggested task's Change before creating or Create event: the page opens the form. */
  onChangeSuggestion: (opening: SuggestionOpening) => void;
  /** The head's Start minutes starts them while it is on: no start card. */
  startElsewhere?: boolean;
  /** A recording is on its way to these minutes (`RecorderPage.coming`). */
  recordingComing?: boolean;
  /** Records the meeting on its page, where this window can. */
  onRecord?: (minutes: Promise<string | null>) => void;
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
          onOpen={onChangeSuggestion}
        />
      );
    case "draft":
      return <StaleMinutes editor={minutes.editor} />;
    default:
      return (
        <MinutesNotYet
          event={event}
          startElsewhere={startElsewhere}
          recordingComing={recordingComing}
          onRecord={onRecord}
        />
      );
  }
}
