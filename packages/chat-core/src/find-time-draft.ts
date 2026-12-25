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
import type { FindTimeEnding } from "@repo/validation";

/**
 * What the Find a time form holds (#6335), kept per channel like the other
 * forms' drafts. Each time is a date and a start, as the event form asks for
 * them, in the organizer's own zone; the form turns them into instants when
 * it posts. Lives apart from the form so the chat shell can build one without
 * loading it (#3716).
 */
export interface FindTimeFormDraft {
  title: string;
  /** Details, optional. */
  note: string;
  times: FindTimeDraftRow[];
  durationMinutes: number;
  closes: FindTimeCloseChoice;
  /** What happens once answers are in. */
  onEnd: FindTimeEnding;
}

/** The event makes itself unless whoever posts it says to be asked. */
const DEFAULT_FIND_TIME_ENDING: FindTimeEnding = "make";

interface FindTimeDraftRow {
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
function findTimeRowInstant(row: FindTimeDraftRow): string | null {
  return localDateTimeToIso(row.date, row.time);
}

/**
 * A blank draft: three times, on the evenings after its answers close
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
    onEnd: DEFAULT_FIND_TIME_ENDING,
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
 * The form's words, the same on web and the phone. It opens from the plus's
 * own row (Paul, 2026-12-25), and from New event's first row, which offers it
 * to someone who finds they don't know the time yet (Paul, 12-07;
 * R15Calendar, #7008); `backToEvent` goes back there.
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
  onEnd: "When answers are in",
  endings: {
    make: "Make the event",
    ask: "Ask me first",
  } satisfies Record<FindTimeEnding, string>,
  details: "Details",
  detailsPlaceholder: "Add details",
  titleNeeded: "Title needed",
  timeNeeded: "Time needed",
  backToEvent: "New event",
  failed: "Couldn't post Find a time.",
} as const;

/**
 * Why Post can't be pressed yet, or `null`: a title first, then every time
 * filled in. Anything else wrong is said when it is pressed
 * ({@link checkFindTimeForm}), as New event does.
 */
export function findTimeFormUnmet(draft: FindTimeFormDraft): string | null {
  if (!draft.title.trim()) return FIND_TIME_FORM_WORDS.titleNeeded;
  return draft.times.some((row) => findTimeRowInstant(row) === null)
    ? FIND_TIME_FORM_WORDS.timeNeeded
    : null;
}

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
