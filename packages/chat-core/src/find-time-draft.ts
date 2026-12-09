import {
  DEFAULT_FIND_TIME_CLOSE,
  DEFAULT_FIND_TIME_DURATION,
  FIND_TIME_OPTIONS_MIN,
  findTimeDraftErrors,
  nextFindTimeStart,
  type FindTimeCloseChoice,
} from "./find-times";
import { localDateTimeToIso } from "./dispatch";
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

/**
 * Find a time inside New event (Paul, 12-07; R15Calendar, #7008): its
 * first row offers it from a conversation, since the vote posts there. The
 * new app's words, the same on web and the phone.
 */
export const FIND_TIME_FORM_WORDS = {
  title: "Find a time",
  send: "Post",
  name: "What it's for",
  times: "Times",
  time: (n: number) => `Time ${n}`,
  removeTime: (n: number) => `Remove time ${n}`,
  addTime: "Add a time",
  atMost: (max: number) => `Find a time can propose up to ${max} times.`,
  length: "Length",
  closes: "Answers close in",
  details: "Details",
  detailsPlaceholder: "Add details",
  backToEvent: "New event",
  failed: "Couldn't post Find a time. Try again.",
} as const;

/**
 * What Post would send, or the first thing wrong and where: the checks
 * `findTimeDraftErrors` makes, read in the form's order.
 */
export function checkFindTimeForm(
  draft: FindTimeFormDraft,
  now: Date,
):
  | { ok: true; startsAt: string[] }
  | {
      ok: false;
      problems: ReturnType<typeof findTimeDraftErrors>;
    } {
  const startsAt = draft.times.map(findTimeRowInstant);
  const problems = findTimeDraftErrors(
    { title: draft.title, note: draft.note, startsAt },
    now.getTime(),
  );
  if (Object.keys(problems).length > 0) return { ok: false, problems };
  return {
    ok: true,
    startsAt: startsAt.filter((value): value is string => value !== null),
  };
}
