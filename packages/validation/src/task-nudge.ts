/**
 * Nudges (#8003; Paul, 2026-12-15: "I would like to be able to nudge people on
 * their tasks if they're not done. we have a lot of overdue tasks";
 * `spec/behavior/tasks.md` § Nudges): whoever gave a task, or an officer
 * (`tasks:manage`), sends its assignee one push about it. The API, the web
 * app and the phone app read the same rule and words from here.
 */

/**
 * A task is nudged at most once in this many seconds, by anyone (Paul's pick,
 * 2026-12-15: "Once a day per task").
 */
export const TASK_NUDGE_WINDOW_SECONDS = 24 * 60 * 60;

/** The most tasks one Nudge all may name. */
export const TASK_NUDGE_MAX_TASKS = 200;

/** What a task needs for Nudge, as the API and both apps read it. */
export interface TaskNudgeFacts {
  /** Its member; a task always has one, kept for a row that has none. */
  assigneeId: string | null;
  /** Who gave it. */
  createdBy: string | null;
  /** Marked done (waiting on a sign-off or signed off). */
  done: boolean;
  /** When it was last nudged, by anyone, or `null`. */
  lastNudgedAt: string | null;
}

/**
 * Whether the viewer may nudge about this task at all: someone else's open
 * task they gave, or any member's when they hold `tasks:manage` (Paul's pick,
 * 2026-12-15: "Whoever gave it, plus officers"). Never their own.
 */
export function mayNudgeTask(
  task: TaskNudgeFacts,
  viewerId: string | null,
  canManage: boolean,
): boolean {
  if (!viewerId || !task.assigneeId || task.done) return false;
  if (task.assigneeId === viewerId) return false;
  return canManage || task.createdBy === viewerId;
}

/** Whether the task was nudged inside the window, so Nudge waits. */
export function nudgedRecently(
  lastNudgedAt: string | null,
  nowMs: number,
): boolean {
  if (!lastNudgedAt) return false;
  const at = Date.parse(lastNudgedAt);
  if (Number.isNaN(at)) return false;
  return nowMs - at < TASK_NUDGE_WINDOW_SECONDS * 1000;
}

// ---------------------------------------------------------------------------
// The words
// ---------------------------------------------------------------------------

export const TASK_NUDGE_WORDS = {
  nudge: "Nudge",
  /** The row and the button once a nudge went out inside the window. */
  nudged: "Nudged",
  /** The Overdue heading's action, for an officer. */
  nudgeAll: "Nudge all",
  /** History: "Nudged by {name}". */
  nudgedBy: (name: string) => `Nudged by ${name}`,
  /** The toast once a nudge went out. */
  sent: (name: string) => `Nudged ${name}`,
  /** Nudge all's toast. */
  sentMany: (people: number) =>
    people === 1 ? "Nudged 1 person" : `Nudged ${people} people`,
  /** What a failed nudge says before its reason. */
  failed: "Couldn't nudge.",
  /** A nudge someone else sent first, inside the window. */
  already: "Already nudged today",
  /** Nudge all's confirm. */
  confirmTitle: (people: number) =>
    people === 1 ? "Nudge 1 person?" : `Nudge ${people} people?`,
  confirmTasks: (tasks: number) =>
    tasks === 1 ? "About 1 overdue task" : `About ${tasks} overdue tasks`,
  /** Nudge all, waiting, once every overdue task was nudged today. */
  noneLeft: "All nudged",
} as const;

/**
 * Who Nudge all reaches, for its confirm: "Sam", "Sam and Lee",
 * "Sam, Lee and Kim", "Sam, Lee, Kim and 4 more".
 */
export function nudgePeopleLine(names: readonly string[]): string {
  const shown = 3;
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= shown) {
    return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  }
  return `${names.slice(0, shown).join(", ")} and ${names.length - shown} more`;
}

/** The push's title: "{Sender} nudged you". */
export function taskNudgeTitle(senderName: string | null): string {
  return `${senderName?.trim() || "Someone"} nudged you`;
}

/**
 * The push's body: the task's title, or the first one's and how many more,
 * one push a person however many of their tasks it covers.
 */
export function taskNudgeBody(titles: readonly string[]): string {
  const [first = "", ...rest] = titles;
  if (rest.length === 0) return first;
  return `${first} and ${rest.length} more`;
}
