import {
  dayDelta,
  formatClockShort,
  formatDayHeading,
  parseInstant,
  parseInstantOrBareLocalNoon,
  isDueOverdue,
} from "@repo/formatting";
import {
  eventDatedPhase,
  eventIsDated,
  eventTimingFieldsOf,
  type EventTimingFields,
} from "@repo/validation";
import { records } from "./narrow";

/**
 * Chat home's Up next (s04; #7872 brings it to the new look): the viewer's
 * next event and nearest owed task, the rules both the phone's chat homes
 * read. Moved here from today's `components/chat/up-next-strip.tsx` so the
 * new look draws the same two rows.
 */

/**
 * Minimal shapes. `GET /v1/tasks` has no response schema; `GET /v1/events`
 * has had one since #4867, and moving this onto it is #4952.
 */
export interface UpNextEvent extends EventTimingFields {
  id: string;
  name: string;
  location: string | null;
  start_time: string;
}

export interface UpNextTask {
  id: string;
  title: string;
  due_date: string;
  status: string;
}

/**
 * A non-empty string, or `null`. Length-checked, not trimmed like
 * `./narrow`'s `str()`: a whitespace-only event name or task title
 * the API accepted still shows here rather than the strip skipping to the
 * next one (#2100 kept that rather than change what the strip shows).
 */
function str(row: Record<string, unknown>, key: string): string | null {
  const raw = row[key];
  return typeof raw === "string" && raw.length > 0 ? raw : null;
}

/** Soonest event whose start is still ahead of `now`. */
export function selectNextEvent(
  events: unknown,
  now: Date,
): UpNextEvent | null {
  const upcoming = records(events)
    .map((row) => {
      const id = str(row, "id");
      const name = str(row, "name");
      const startTime = str(row, "start_time");
      if (!id || !name || !startTime) return null;
      const start = parseInstant(startTime);
      if (!start) return null;
      const at = start.getTime();
      const shape = eventTimingFieldsOf(row);
      // An all-day or time-TBD event is next by its own days, not its
      // stored midnight (#6098): still ahead until its first day, then it's
      // under way rather than next.
      if (eventIsDated(shape)) {
        if (eventDatedPhase(shape, now) !== "before") return null;
      } else if (at < now.getTime()) return null;
      return {
        at,
        event: {
          id,
          name,
          location: str(row, "location"),
          start_time: startTime,
          ...shape,
        },
      };
    })
    .filter((entry): entry is { at: number; event: UpNextEvent } => !!entry);

  upcoming.sort((a, b) => a.at - b.at);
  return upcoming[0]?.event ?? null;
}

/**
 * Nearest task still owed. `COMPLETED` is excluded; `OVERDUE` deliberately is
 * not — an overdue task is the most urgent thing the strip can say.
 *
 * Sort keys go through {@link parseInstantOrBareLocalNoon}, the same parse as
 * {@link formatDueDate} / {@link isDueUrgent}. `new Date("YYYY-MM-DD")` is UTC
 * midnight; mixing that with the noon parse would pick a different "nearest"
 * task if a chat card ever handed a full timestamp beside a bare due date.
 */
/**
 * `viewerUserId` is required, not optional, because `GET /v1/tasks` widens for
 * an admin — `TaskService.list` reads the whole chapter for `tasks:manage` and
 * pins everyone else to `assigneeId: userId` — and this strip is drawn as the viewer's
 * one glanceable "what's next". Unfiltered, a `tasks:manage` officer saw
 * whichever member's task fell due soonest, in destructive red, occupying the
 * single slot their own task should hold; tapping it landed on a board that is
 * assignee-filtered, so the task was not there. the phone's `lib/tasks/board.ts` already
 * applies this rule (`assignee_id !== viewerUserId` → skip) and `useTasks`'s own
 * docblock states it: "A surface drawn as a personal board therefore has to
 * filter by assignee itself." A `null` id yields no task rather than an
 * unfiltered one.
 */
export function selectNextTask(
  tasks: unknown,
  viewerUserId: string | null,
): UpNextTask | null {
  if (!viewerUserId) return null;
  const open = records(tasks)
    .filter((row) => str(row, "assignee_id") === viewerUserId)
    .map((row) => {
      const id = str(row, "id");
      const title = str(row, "title");
      const dueDate = str(row, "due_at") ?? str(row, "due_date");
      const status = str(row, "status") ?? "TODO";
      if (!id || !title || !dueDate) return null;
      if (status === "COMPLETED") return null;
      const parsed = parseInstantOrBareLocalNoon(dueDate);
      if (!parsed) return null;
      const at = parsed.getTime();
      return { at, task: { id, title, due_date: dueDate, status } };
    })
    .filter((entry): entry is { at: number; task: UpNextTask } => !!entry);

  open.sort((a, b) => a.at - b.at);
  return open[0]?.task ?? null;
}

/**
 * The day in words, never abbreviated (owner, 2026-11-07): "Today",
 * "Tomorrow", a weekday inside the coming week ("Sunday"), else the full date
 * ("November 14", or "January 5, 2027" outside this year). `@repo/formatting`'s
 * `formatDayHeading`, which the Events
 * tab heads its days with, so the strip and the list say a day the same way.
 * Exported for the strip's due line too.
 */
export function formatDayWord(at: Date, now: Date): string {
  return formatDayHeading(at, now) ?? "";
}

/** The day in words, then the clock time while it is inside the coming week. */
export function formatEventTime(startTime: string, now: Date): string {
  const start = parseInstant(startTime);
  if (!start) return "";
  const day = formatDayWord(start, now);
  const days = dayDelta(now, start);
  if (days < 0 || days >= 7) return day;
  const clock = start.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${day} ${clock}`;
}

/**
 * A task due date as an instant.
 *
 * `tasks.due_date` is a bare `YYYY-MM-DD`, which `new Date()` reads as UTC
 * **midnight** — the previous local day for everyone west of Greenwich. Fed to
 * the local-calendar `dayDelta`, that made every due date land one day
 * early: a task due Saturday painted `destructive` on Thursday for every US
 * user. Local noon is the fix the phone's `lib/more/service-hours.ts` already documents.
 *
 * A full timestamp is passed through untouched, because the chat `kind:"task"`
 * card can carry one and forcing `T12:00:00` onto it would produce `NaN`.
 */
function parseDueInstant(value: string): Date | null {
  // Bare YYYY-MM-DD at local noon (protected cluster) so no timezone shifts
  // the due date a day. Full timestamps pass through — appending T12:00:00
  // to one yields NaN.
  return parseInstantOrBareLocalNoon(value);
}

export function formatDueDate(dueDate: string, now: Date): string {
  const due = parseDueInstant(dueDate);
  if (!due) return "";
  const days = dayDelta(now, due);
  // A task due at a time (a full timestamp, #4003) is overdue from that
  // minute, and today it says when.
  const timed = dueDate.length > 10;
  if (days < 0 || (timed && due.getTime() <= now.getTime())) return "Overdue";
  if (days === 0)
    return timed ? `Due at ${formatClockShort(due)}` : "Due today";
  if (days === 1) return "Due tomorrow";
  return `Due ${formatDayWord(due, now)}`;
}

/**
 * Past due — the one state drawn in red. Due today or tomorrow stays plain,
 * as on web (Shawn's pick, #4133, 2026-11-12; until then today and tomorrow
 * were red too). The rule is `@repo/formatting`'s `isDueOverdue`.
 */
export function isDueUrgent(dueDate: string, now: Date): boolean {
  return isDueOverdue(dueDate, now);
}
