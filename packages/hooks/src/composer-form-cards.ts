import { eventCardFacts, eventCardType } from "@repo/chat-core/card-lines";
import {
  eventComposerCard,
  pollComposerCard,
  taskComposerCard,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import type { EventInput, TaskInput } from "@repo/chat-core/dispatch";
import { closesAtFor, type PollCloseChoice } from "@repo/chat-core/poll-draft";
import { buildPollMessage } from "@repo/chat-core/polls";
import { CHAT_CARD_WORDS, type PointWords } from "@repo/validation";
import { taskDueLine } from "./task-card";

/*
  The cards the plus's three forms put in a conversation's box (#8187), from
  what each form checked: one builder per form, so web's panes and the
  phone's screens draw and send the same card.
*/

/** New poll's card: it closes as long after Send as the member picked. */
export function pollFormComposerCard(
  poll: {
    question: string;
    options: string[];
    closes: PollCloseChoice;
    multiple: boolean;
  },
  now: Date,
): ComposerCard {
  return pollComposerCard(
    buildPollMessage({
      question: poll.question,
      options: poll.options,
      closesAt: closesAtFor(poll.closes, now),
      multiple: poll.multiple,
    }),
    now,
    poll.closes,
  );
}

/** New task's card, for its one person, named as the task card names them. */
export function taskFormComposerCard(
  input: TaskInput,
  name: string | null,
  now: Date,
): ComposerCard {
  return taskComposerCard(input, {
    who: CHAT_CARD_WORDS.assignedTo(name),
    due:
      taskDueLine(input.due_at ?? input.due_date ?? null, null, now)?.text ??
      null,
  });
}

/** New event's card, drawn as the event's card will be. */
export function eventFormComposerCard(
  input: EventInput,
  type: { name: string; color_key: string | null } | undefined,
  words: PointWords,
  now: Date,
): ComposerCard {
  return eventComposerCard(input, {
    type: eventCardType(type?.name, { required: input.is_mandatory }),
    facts: eventCardFacts(
      {
        event_id: "",
        name: input.name,
        start_time: input.start_time,
        end_time: input.end_time,
        location: input.location ?? null,
        point_value: input.point_value ?? 0,
        is_mandatory: input.is_mandatory ?? false,
        check_in_opens_minutes: 0,
        created_at: now.toISOString(),
      },
      now,
      words,
    ),
    colour: type?.color_key ?? null,
  });
}
