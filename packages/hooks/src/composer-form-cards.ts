import {
  cardFacts,
  eventCardFacts,
  eventCardType,
  taskCardFacts,
} from "@repo/chat-core/card-lines";
import {
  documentComposerCard,
  eventComposerCard,
  pollComposerCard,
  sharedEventComposerCard,
  sharedTaskComposerCard,
  taskComposerCard,
  type ComposerCard,
} from "@repo/chat-core/composer-card";
import type { EventInput, TaskInput } from "@repo/chat-core/dispatch";
import { closesAtFor, type PollCloseChoice } from "@repo/chat-core/poll-draft";
import { buildPollMessage } from "@repo/chat-core/polls";
import {
  attendanceSetApart,
  attendanceToWire,
  CHAT_CARD_WORDS,
  DEFAULT_POINT_WORDS,
  eventLimitsAudience,
  type EventAttendanceDraft,
  type PointWords,
  type TaskProofKind,
} from "@repo/validation";
import { taskDueLine } from "./task-card";

/*
  The cards that wait in a conversation's box (#8187): what the plus's three
  forms checked, and a task, event or document sent there from its own menu
  (Send in chat). One builder each, so web and the phone draw and send the
  same card.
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

/**
 * New event's card, drawn as the event's card will be. `attendance` is the
 * form's own answer to who's coming: it alone knows whom Everyone leaves out
 * anyway from whom the member left out.
 */
export function eventFormComposerCard(
  input: EventInput,
  attendance: EventAttendanceDraft,
  type: { name: string; color_key: string | null } | undefined,
  words: PointWords,
  now: Date,
): ComposerCard {
  return eventComposerCard(
    input,
    {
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
    },
    eventLimitsAudience(attendanceToWire(attendanceSetApart(attendance))),
  );
}

/** What Send in chat reads of a task: its row as Calendar and its page hold it. */
export interface SharedTaskRecord {
  id: string;
  title: string;
  dueAt: string | null;
  dueDay: string | null;
  proofKind: TaskProofKind | null;
  pointReward: number | null;
}

/** A task sent here from its own menu, drawn as its card will be. */
export function sharedTaskCard(
  task: SharedTaskRecord,
  /** Its person's name, as the task card names them. */
  name: string | null,
  now: Date,
  words: PointWords = DEFAULT_POINT_WORDS,
): ComposerCard {
  return sharedTaskComposerCard(task.id, {
    title: task.title,
    meta: cardFacts(
      CHAT_CARD_WORDS.assignedTo(name),
      taskCardFacts({
        due: taskDueLine(task.dueAt ?? task.dueDay, null, now)?.text ?? null,
        proofKind: task.proofKind,
        points: task.pointReward ?? 0,
        words,
      }),
    ),
  });
}

/** What Send in chat reads of an event: the menu's row, and what else it has. */
export interface SharedEventRecord {
  id: string;
  name: string;
  start_time: string;
  end_time?: string | null;
  location?: string | null;
  point_value?: number | null;
  is_mandatory?: boolean | null;
  /** Its type's name and colour, where the caller has them. */
  type?: { name: string; color_key: string | null } | null;
}

/** An event sent here from its own menu, drawn as its card will be. */
export function sharedEventCard(
  event: SharedEventRecord,
  now: Date,
  words: PointWords = DEFAULT_POINT_WORDS,
): ComposerCard {
  return sharedEventComposerCard(event.id, {
    type: eventCardType(event.type?.name, {
      required: event.is_mandatory ?? false,
    }),
    title: event.name,
    meta: eventCardFacts(
      {
        event_id: event.id,
        name: event.name,
        start_time: event.start_time,
        end_time: event.end_time ?? event.start_time,
        location: event.location ?? null,
        point_value: event.point_value ?? 0,
        is_mandatory: event.is_mandatory ?? false,
        check_in_opens_minutes: 0,
        created_at: now.toISOString(),
      },
      now,
      words,
    ),
    colour: event.type?.color_key ?? null,
  });
}

/**
 * A document sent here from its own menu: its name and folder. Sending it
 * never changes who can open it; the box says how many here can't
 * (`useDocumentChannelReach`).
 */
export function sharedDocumentCard(doc: {
  id: string;
  name: string;
  folder: string | null;
}): ComposerCard {
  return documentComposerCard(doc.id, {
    name: doc.name,
    meta: doc.folder ?? "",
  });
}
