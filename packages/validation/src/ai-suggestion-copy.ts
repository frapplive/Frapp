import { TOAST_UNDO_WORD } from "./component-words";
import { meetingDayLabel } from "./meeting-copy";

/**
 * The words around suggested tasks (#4313, `spec/behavior/meetings.md`
 * § Suggested tasks), shared by web and mobile.
 */
export const AI_SUGGESTION_COPY = {
  heading: "Suggested tasks",
  /**
   * The phone's one list of everything waiting: suggested tasks and, since
   * #3930, events from this time last year.
   */
  listHeading: "Suggested",
  fromActionItems:
    "From the action items. Nothing is a task until you create it.",
  fromMinutesOf: "From the minutes of",
  /**
   * A task made from minutes names them by the meeting's id (#5562), so the
   * task screens read its name as it is now: "Minutes" over the meeting's
   * name, a link to them, on the web's panel and the phone's task screen
   * alike ("From" already names who assigned it). Shown only to someone who
   * may read those minutes.
   */
  taskMinutes: "Minutes",
  aMeeting: "a meeting",
  meetingFallback: "Meeting minutes",
  /**
   * The button that makes the task for whoever it names. "Accept" read as
   * taking the task on yourself (Paul, 2026-11-18: "accept looks like a way
   * for me to say, oh, this is mine"), so it says what it does.
   */
  accept: "Create task",
  dismiss: "Dismiss",
  change: "Change before creating",
  /**
   * The card's ⋯ menu: Change before creating, Add to next meeting's agenda,
   * Dismiss, Report this.
   */
  more: "More",
  /**
   * Instead of a task, the action item goes onto the agenda of the next
   * meeting with the same people (#5790; Shawn, 2026-11-20).
   */
  toAgenda: "Add to next meeting's agenda",
  /** What happened, said in the toast (web) or above the list (phone). */
  toAgendaPlaced: (meeting: string) => `Added to ${meeting}`,
  toAgendaPlacedNext: "Added to the next meeting's agenda",
  toAgendaOffered: (meeting: string) => `Suggested on ${meeting}`,
  toAgendaOfferedNext: "Suggested on the next meeting",
  toAgendaOfferedBody: "It's under Suggested there, for an officer to add.",
  toAgendaWaiting: (name: string) =>
    `Will be added to the next ${name} when it's scheduled`,
  toAgendaWaitingBody: "If none is scheduled in 30 days, it's dropped.",
  toAgendaOpen: "Open",
  undo: TOAST_UNDO_WORD,
  undone: "Put back in suggested tasks",
  undoFailed: "Couldn't undo that",
  toAgendaFailed: "Couldn't send that to the next meeting's agenda",
  accepting: "Creating…",
  acceptAll: (count: number) => `Create all ${count}`,
  acceptReady: (count: number) => `Create the ${count} that say who and when`,
  /** Where the officer is in the list, one suggestion at a time. */
  position: (at: number, of: number) => `${at} of ${of}`,
  previous: "Previous suggestion",
  next: "Next suggestion",
  /** Who or when filled in by Frapp rather than said in the meeting. */
  suggestedWho: "Suggested from the minutes",
  suggestedDue: "Suggested: a week after the meeting",
  who: "Who?",
  /** The due chip while no day is set. */
  when: "When?",
  missingWho: "Pick who this is for.",
  created: "Task created",
  createdCount: (count: number) =>
    count === 1 ? "1 task created" : `${count} tasks created`,
  stillListed: (count: number) =>
    `${count} couldn't be created and ${count === 1 ? "is" : "are"} still listed.`,
  acceptFailed: "Couldn't create the task",
  acceptAllFailed: "Couldn't create the tasks",
  dismissFailed: "Couldn't dismiss the suggestion",
  tryAgain: "Try again in a moment.",
  /** The phone's one row on Tasks, and the title of the list it opens. */
  waiting: (count: number) =>
    count === 1 ? "1 suggested task" : `${count} suggested tasks`,
  empty:
    "Nothing is waiting. Suggested tasks show here after minutes are posted.",
  loadFailedTitle: "Couldn't load suggested tasks",
  loadFailedBody: "Check your connection and try again.",
} as const;

/**
 * The suggestion card's Task / Event switch and its Event side (#8159; Paul,
 * 2026-12-17, the kind switch of a calendar's create sheet), on web and the
 * phone alike.
 */
export const SUGGESTION_KIND_COPY = {
  /** The switch's own name, for a screen reader. */
  switchLabel: (title: string) => `Make ${title} a task or an event`,
  task: "Task",
  event: "Event",
  /** The Event segment's hover word when the officer can't create events. */
  eventNotAllowed: "Events need permission",
  /** The Event side's chips. */
  day: "Day?",
  /** The Day chip's hover word when Frapp read the day from the minutes. */
  suggestedDay: "Day from the minutes",
  time: "Time?",
  /** Who's coming: the New event form's default, set there; its hover word. */
  whoComing: "Who's coming",
  /** What Who's coming shows: the form's default, the whole chapter. */
  everyone: "Everyone",
  /** The Event side's main button: opens New event filled in. */
  createEvent: "Create event",
  /** Said once the form made the event, with Open. */
  createdEvent: (name: string) => `Created ${name}`,
  open: "Open",
  /** Said when the event was made but the suggestion couldn't record it. */
  linkFailed: "Couldn't mark the suggestion as made",
} as const;

/**
 * How the minutes drafter writes an action item whose job is to put an event
 * on the calendar (#8159): "Create event: Rush postering night", the event's
 * own name after the colon, its day as the item's due date. A prompt
 * convention, not a field: the draft's reply format sits at the provider's
 * grammar limit, and it refused even one more string (2026-12-17). An
 * officer may type the same.
 */
export const ACTION_ITEM_EVENT_PREFIX = "Create event:";

/**
 * The event an action item says to create (`ACTION_ITEM_EVENT_PREFIX`), or
 * null for any other line: its name, and its day from the item's due date.
 */
export function actionItemEventOf(
  text: string,
  dueDate: string | null,
): { name: string; date: string | null } | null {
  const match = /^\s*create\s+event\s*:\s*(.+)$/i.exec(text);
  const name = match?.[1]
    ?.trim()
    .replace(/[.!]+$/, "")
    .trim();
  if (!name) return null;
  return {
    name: name.charAt(0).toUpperCase() + name.slice(1),
    date: dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : null,
  };
}

/**
 * An event's name from an action item that asks for one to be made, for an
 * item drafted before the drafter named events (#8159): the leading "Create
 * the event for", "Plan", "Set up the …" and the like are taken off, so
 * "Create the event for the rush postering night" is "Rush postering night".
 * A line that doesn't start that way is kept as it is.
 */
export function eventNameFrom(text: string): string {
  const trimmed = text.trim();
  const stripped = trimmed
    .replace(
      /^(?:create|make|plan|schedule|set\s+up|setup|organi[sz]e|arrange|book|host|hold|put\s+on)\s+/i,
      "",
    )
    .replace(
      /^(?:(?:the|an?)\s+)?(?:event|calendar\s+event)\s+(?:for|of)\s+/i,
      "",
    )
    .replace(/^(?:the|an?)\s+/i, "")
    .replace(/[.!]+$/, "")
    .trim();
  if (!stripped) return trimmed;
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

/** Why an accept or dismiss was refused, in words an officer can act on. */
const REFUSALS: Record<string, string> = {
  "ai.suggestion.decided": "Another officer already decided this one.",
  "ai.suggestion.expired": "This suggestion expired.",
  "ai.suggestion.accepting": "Another officer is accepting this one right now.",
  "ai.suggestion.not_found":
    "This suggestion is gone. What it came from changed.",
  "ai.suggestion.not_handled_here":
    "These minutes' meeting was deleted, so there's no next meeting to add it to.",
};

/** The line for a refusal code, or null for one this build has no words for. */
export function aiSuggestionRefusalLine(
  code: string | null | undefined,
): string | null {
  return REFUSALS[code ?? ""] ?? null;
}

/** Where Add to next meeting's agenda put an item (#5790). */
export const NEXT_AGENDA_OUTCOMES = ["placed", "offered", "waiting"] as const;
export type NextAgendaOutcomeKind = (typeof NEXT_AGENDA_OUTCOMES)[number];

/**
 * What Add to next meeting's agenda says it did (#5790), the same on web and
 * phone: "Added to Chapter Meeting, Sunday, November 22", "Suggested on …"
 * when it went under Suggested there (the officer can't edit that meeting,
 * or its agenda is full), or "Will be added to the next Chapter Meeting when
 * it's scheduled". A meeting the officer can't see is never named.
 */
export function nextAgendaOutcomeLines(
  outcome: {
    outcome: NextAgendaOutcomeKind;
    meeting: { name: string; start_time: string } | null;
    source_name: string;
  },
  now: Date = new Date(),
): { title: string; body: string | null } {
  const where = outcome.meeting
    ? [outcome.meeting.name, meetingDayLabel(outcome.meeting.start_time, now)]
        .filter(Boolean)
        .join(", ")
    : "";
  if (outcome.outcome === "placed") {
    return {
      title: where
        ? AI_SUGGESTION_COPY.toAgendaPlaced(where)
        : AI_SUGGESTION_COPY.toAgendaPlacedNext,
      body: null,
    };
  }
  if (outcome.outcome === "offered") {
    return {
      title: where
        ? AI_SUGGESTION_COPY.toAgendaOffered(where)
        : AI_SUGGESTION_COPY.toAgendaOfferedNext,
      body: AI_SUGGESTION_COPY.toAgendaOfferedBody,
    };
  }
  return {
    title: AI_SUGGESTION_COPY.toAgendaWaiting(outcome.source_name || "meeting"),
    body: AI_SUGGESTION_COPY.toAgendaWaitingBody,
  };
}

/**
 * Why a suggestion was dismissed, when the member says (2026-12-01): kept as
 * a code in the change log so Frapp can learn what it gets wrong
 * (`spec/behavior/ai.md` § Stored AI text). `already_doing` is "We already
 * do this" on a suggestion from last year (#3930); the rest are for a card
 * that asks why, which no screen has yet (#6500). Leaving it out is a plain
 * dismissal.
 */
export const AI_SUGGESTION_DISMISS_REASONS = [
  "already_doing",
  "not_a_task",
  "already_done",
  "wrong_details",
  "other",
] as const;
export type AiSuggestionDismissReasonCode =
  (typeof AI_SUGGESTION_DISMISS_REASONS)[number];
