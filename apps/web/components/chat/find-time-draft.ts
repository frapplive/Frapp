import {
  DEFAULT_FIND_TIME_CLOSE,
  DEFAULT_FIND_TIME_DURATION,
  FIND_TIME_OPTIONS_MIN,
  nextFindTimeStart,
  type FindTimeCloseChoice,
} from "@repo/chat-core/find-times";
import { localDateTimeToIso } from "@repo/chat-core/dispatch";
import { localClock, localIsoDate } from "@repo/formatting";

/**
 * What the + card's Find a time form holds (#6335), kept per channel like the
 * other forms' drafts. Each time is a date and a start, as the event form
 * asks for them, in the organizer's own zone; the form turns them into
 * instants when it posts. Lives apart from the form so the chat shell can
 * build one without loading it (#3716).
 */
export interface FindTimeFormDraft {
  title: string;
  /** Details, optional. */
  note: string;
  times: FindTimeDraftRow[];
  durationMinutes: number;
  closes: FindTimeCloseChoice;
}

export interface FindTimeDraftRow {
  /** The row's own key, so removing one keeps the caret in the others. */
  key: string;
  /** `YYYY-MM-DD`, or empty. */
  date: string;
  /** `HH:MM`, or empty. */
  time: string;
}

let rowSequence = 0;
const nextKey = () => `t${(rowSequence += 1)}`;

function rowAt(at: Date): FindTimeDraftRow {
  return { key: nextKey(), date: localIsoDate(at), time: localClock(at) };
}

/** A row's start as an instant, or `null` while its date or time is unreadable. */
export function findTimeRowInstant(row: FindTimeDraftRow): string | null {
  return localDateTimeToIso(row.date, row.time);
}

/**
 * A blank draft: three times, tomorrow at 7 PM and the two evenings after
 * (`nextFindTimeStart`), an hour long, closing in three days.
 */
export function emptyFindTimeDraft(now: Date = new Date()): FindTimeFormDraft {
  const times: FindTimeDraftRow[] = [];
  const starts: string[] = [];
  for (let i = 0; i < FIND_TIME_OPTIONS_MIN; i += 1) {
    const at = nextFindTimeStart(starts, now.getTime());
    starts.push(at.toISOString());
    times.push(rowAt(at));
  }
  return {
    title: "",
    note: "",
    times,
    durationMinutes: DEFAULT_FIND_TIME_DURATION,
    closes: DEFAULT_FIND_TIME_CLOSE,
  };
}

/** The draft with one more time, the evening after its latest. */
export function addFindTimeRow(
  draft: FindTimeFormDraft,
  now: Date = new Date(),
): FindTimeFormDraft {
  const starts = draft.times
    .map(findTimeRowInstant)
    .filter((at): at is string => at !== null);
  return {
    ...draft,
    times: [...draft.times, rowAt(nextFindTimeStart(starts, now.getTime()))],
  };
}
