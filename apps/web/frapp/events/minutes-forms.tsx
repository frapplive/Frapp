"use client";

import { useState } from "react";
import { EVENT_FORM_LABELS } from "@repo/chat-core/event-form";
import { TASK_FORM_LABELS } from "@repo/chat-core/task-form";
import { useMeeting } from "@repo/hooks";
import {
  suggestedTaskFormWho,
  useMeetingSuggestion,
  type MeetingSuggestion,
} from "@repo/hooks/suggested-task-card";
import {
  LAST_YEAR_COPY,
  MINUTES_PAGE_COPY,
  eventWebHref,
  minutesWebHref,
  readMeetingContent,
} from "@repo/validation";
import { useOpen } from "@repo/ui/web/page-move";
import {
  OpeningForm,
  useLeaveUnopened,
  useSuggestionAnswered,
} from "../shell/opening-form";
import { useAddress } from "../shell/use-address";
import { ActionItemTaskPane, SuggestionTaskPane } from "../tasks/task-form";
import { NewEventPane } from "./event-form";
import { say } from "./suggested-task-card";

/**
 * The forms a meeting's minutes open beside them (`minutesFormPath`): New task
 * or New event filled in from a suggestion, and New task from a line of
 * theirs. Each is a step of its own, so its arrow, Back and Escape go back to
 * the minutes as they were.
 */

/** Why a suggestion can't open its form, or `null`. */
function cantOpen({ status }: MeetingSuggestion) {
  if (status === "gone") return LAST_YEAR_COPY.gone;
  return status === "error" ? MINUTES_PAGE_COPY.cantLoad : null;
}

/** Change before creating: New task on the suggestion as its card stands. */
export function SuggestedTaskForm({
  meetingId,
  suggestionId,
}: {
  meetingId: string;
  suggestionId: string;
}) {
  const { finish } = useAddress();
  const suggestion = useMeetingSuggestion(meetingId, suggestionId);
  useLeaveUnopened(cantOpen(suggestion));
  if (suggestion.status !== "ready") {
    return <OpeningForm heading={TASK_FORM_LABELS.newTitle} />;
  }
  const { card, decided } = suggestion;
  return (
    <SuggestionTaskPane
      decided={decided}
      seed={{
        suggestionId,
        title: card.title,
        description: card.item.task.description ?? null,
        // Everyone invited or a set opens kept, until a pick replaces it.
        ...suggestedTaskFormWho(card.who),
        due: card.due,
        guessed: card.guessed,
      }}
      onClose={() => finish()}
      onCreated={() => finish()}
    />
  );
}

/**
 * Create event (#8159): New event on the suggestion, which is that event once
 * it is made.
 */
export function SuggestedEventForm({
  meetingId,
  suggestionId,
}: {
  meetingId: string;
  suggestionId: string;
}) {
  const { finish } = useAddress();
  const open = useOpen();
  const suggestion = useMeetingSuggestion(meetingId, suggestionId);
  useLeaveUnopened(cantOpen(suggestion));
  useSuggestionAnswered(
    suggestion.status === "ready" ? suggestion.decided : null,
  );
  if (suggestion.status !== "ready") {
    return <OpeningForm heading={EVENT_FORM_LABELS.newTitle} />;
  }
  const { card } = suggestion;
  return (
    <NewEventPane
      seed={card.eventSeed(
        new URL(minutesWebHref(meetingId), window.location.href).href,
      )}
      onClose={() => finish()}
      onCreated={() => finish()}
      settle={(eventId, name) =>
        void card
          .madeEvent(eventId, name)
          .then((outcome) =>
            say(outcome, ({ id }) => open(eventWebHref(id), "side")),
          )
      }
    />
  );
}

/** Make a task (#6062), of the line at `index` of the minutes' own list. */
export function MinutesItemForm({
  meetingId,
  index,
}: {
  meetingId: string;
  index: number;
}) {
  const { finish } = useAddress();
  const read = useMeeting(meetingId);
  const now = readMeetingContent(read.data?.content).action_items[index];
  // As the form opened on it: minutes changed meanwhile never make a task of
  // another line.
  const [item, setItem] = useState(now);
  if (now && !item) setItem(now);
  useLeaveUnopened(
    !item && (read.data || read.isError) ? MINUTES_PAGE_COPY.cantLoad : null,
  );
  return item ? (
    <ActionItemTaskPane
      meetingId={meetingId}
      row={{ index, item }}
      onClose={() => finish()}
      onCreated={() => finish()}
    />
  ) : (
    <OpeningForm heading={MINUTES_PAGE_COPY.tasks.makeTask} />
  );
}
