import type { EventFormDraft } from "@repo/chat-core/event-form";
import type { MinutesTaskRow } from "@repo/hooks/event-minutes";
import type { TaskSuggestionEdits } from "@repo/hooks/use-ai-suggestions";
import type { SuggestionTaskSeed } from "../tasks/task-form-screen";

/** Change before creating's form, opened on a suggestion, and its accept. */
export type SuggestionChange = {
  seed: SuggestionTaskSeed;
  create: (task: TaskSuggestionEdits) => Promise<void>;
};

/**
 * Change before creating's hand-off (#7976). The suggestion's card hands
 * its form what it holds and its accept here, then pushes New task's own
 * screen (`changeSuggestionPath`), so the form is a screen of its own over
 * the meeting: Back, a swipe and Android's back all come back to the
 * meeting, where drawing it in place of the meeting let them leave the
 * meeting too. Cancel asks about unsaved changes as every form's does; a
 * swipe doesn't ask, as on every pushed form (`useUnsavedGuard`). The
 * accept stays the card's, since the meeting's screen stays open under the
 * form. Kept in memory only, as `handEventFormPrefill` is: an app reopened
 * on the form's address finds nothing handed and goes back.
 */
let handed: SuggestionChange | null = null;

export function handSuggestionChange(change: SuggestionChange | null): void {
  handed = change;
}

/** What the card handed, while it stands. */
export function handedSuggestionChange(): SuggestionChange | null {
  return handed;
}

/** Make a task's form, opened on a Not tasks yet row of posted minutes (#6062). */
export type ActionItemTaskHandoff = {
  meetingId: string;
  row: Pick<MinutesTaskRow, "index" | "item">;
};

/**
 * Make a task's hand-off (#6062), as Change before creating's: the row
 * hands its item here and pushes New task's screen (`makeTaskOfItemPath`),
 * so Back comes to the meeting again. In memory only, for the same reason.
 */
let handedItem: ActionItemTaskHandoff | null = null;

export function handActionItemTask(item: ActionItemTaskHandoff | null): void {
  handedItem = item;
}

/** What the row handed, while it stands. */
export function handedActionItemTask(): ActionItemTaskHandoff | null {
  return handedItem;
}

/** Create event's hand-off (#8159): New event's seed, and what follows the create. */
export type SuggestionEventHandoff = {
  seed: { draft: EventFormDraft; key: string };
  /** Records the made event on the suggestion, and says so. */
  onCreated: (eventId: string | null, name: string) => void;
};

/**
 * Create event's hand-off, as Change before creating's: the card hands New
 * event its seed and what to do once the event is made, then pushes New
 * event's screen (`suggestionEventPath`) over the meeting. In memory only.
 */
let handedEvent: SuggestionEventHandoff | null = null;

export function handSuggestionEvent(
  event: SuggestionEventHandoff | null,
): void {
  handedEvent = event;
}

/** What the card handed, while it stands. */
export function handedSuggestionEvent(): SuggestionEventHandoff | null {
  return handedEvent;
}
