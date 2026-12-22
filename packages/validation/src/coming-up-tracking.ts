/**
 * What already tracks each date in a minutes' Coming up (#5672; Paul,
 * 2026-11-19: "loves the Coming up dates and wants them tracked: reminders,
 * calendar, tasks for the right people").
 *
 * Both apps call it on what the viewer can already see, the chapter's events
 * and the tasks the server lists for them, so a date never names an event or
 * a task its reader couldn't open. Words, not a model, as for spotting a
 * task the chapter already has (`similar-task.ts`).
 */

import { meetingLocalDay } from "./meeting-copy";

export interface ComingUpEventCandidate {
  id: string;
  name: string;
  start_time: string;
}

export interface ComingUpTaskCandidate {
  id: string;
  title: string;
  /** `YYYY-MM-DD`. */
  due_date: string;
  assignee_id: string;
  /** Copies of one task for several people share it, and count as one. */
  group_id?: string | null;
}

export interface ComingUpDateTracking<
  E extends ComingUpEventCandidate,
  T extends ComingUpTaskCandidate,
> {
  /** The event on that day whose name shares the most words with the date. */
  event: E | null;
  /**
   * The tasks due that day about the same thing, one per task given to
   * several people, with how many people it went to.
   */
  tasks: (T & { people: number })[];
}

/** Words that say nothing about what a date is for. */
const FILLER = new Set([
  "and",
  "are",
  "for",
  "from",
  "the",
  "our",
  "out",
  "this",
  "that",
  "will",
  "with",
  "due",
  "day",
  "meeting",
  "chapter",
  "back",
  "next",
  "week",
]);

/**
 * The words that say what a line is about: lowercased, a possessive and a
 * plural's "s" taken off, three letters or more, filler left out. "Winter
 * formal at the Hilton" is {winter, formal, hilton}.
 */
function aboutWords(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text
    .normalize("NFKC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}'’]+/u)) {
    let word = raw.replace(/['’]s?$/u, "");
    if (word.length > 4 && word.endsWith("s") && !word.endsWith("ss")) {
      word = word.slice(0, -1);
    }
    if (word.length >= 3 && !FILLER.has(word)) out.add(word);
  }
  return out;
}

function sharedWords(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return shared;
}

/** Of one day's events, the one whose name shares the most words, or null. */
function closestEvent<E extends ComingUpEventCandidate>(
  about: Set<string>,
  sameDay: readonly E[],
): E | null {
  let event: E | null = null;
  let best = 0;
  for (const candidate of sameDay) {
    const shared = sharedWords(about, aboutWords(candidate.name));
    if (shared > best) {
      event = candidate;
      best = shared;
    }
  }
  return event;
}

/**
 * The chapter's event on `day` (`YYYY-MM-DD`, the meeting's local day) that
 * `text` is about: the one sharing the most words of what it is about, or
 * null when none shares one. Coming up's date row reads its event this way,
 * and so does a suggestion on the Event side (#8159), whose Same event row
 * names it. The day narrows it to a handful, so one shared word is enough.
 */
export function sameDayEvent<E extends ComingUpEventCandidate>(
  text: string,
  day: string,
  events: readonly E[],
): E | null {
  return closestEvent(
    aboutWords(text),
    events.filter(
      (event) =>
        !Number.isNaN(new Date(event.start_time).getTime()) &&
        meetingLocalDay(event.start_time) === day,
    ),
  );
}

/**
 * For each date: the event that day and the tasks due that day that share a
 * word of what it is about. The day already narrows it to a handful, so one
 * shared word is enough: "Formal" is the day's "Winter formal at the Hilton",
 * and "Collect dues from brothers" is the day's "Dues to the treasurer",
 * while a task due that day about something else ("Order pledge pins") is
 * not.
 */
export function comingUpTracking<
  E extends ComingUpEventCandidate,
  T extends ComingUpTaskCandidate,
>(
  dates: readonly { date: string; text: string }[],
  context: { events: readonly E[]; tasks: readonly T[] },
): ComingUpDateTracking<E, T>[] {
  const eventsByDay = new Map<string, E[]>();
  for (const event of context.events) {
    if (Number.isNaN(new Date(event.start_time).getTime())) continue;
    const day = meetingLocalDay(event.start_time);
    eventsByDay.set(day, [...(eventsByDay.get(day) ?? []), event]);
  }
  const people = new Map<string, number>();
  for (const task of context.tasks) {
    if (task.group_id) {
      people.set(task.group_id, (people.get(task.group_id) ?? 0) + 1);
    }
  }
  return dates.map(({ date, text }) => {
    const about = aboutWords(text);
    const event = closestEvent(about, eventsByDay.get(date) ?? []);
    const groups = new Set<string>();
    const tasks: (T & { people: number })[] = [];
    for (const task of context.tasks) {
      if (task.due_date !== date) continue;
      if (sharedWords(about, aboutWords(task.title)) === 0) continue;
      if (task.group_id) {
        if (groups.has(task.group_id)) continue;
        groups.add(task.group_id);
      }
      tasks.push({
        ...task,
        people: task.group_id ? (people.get(task.group_id) ?? 1) : 1,
      });
    }
    return { event, tasks };
  });
}
