/**
 * The `@` and `+` picks a chat draft holds, kept with its words (#6844).
 *
 * A pick is a label in the draft's text (`@Jane Doe`, `+Book the venue`) plus
 * who or what it names, held beside the text until the send. A draft's words
 * are stored so they outlive the page or the app; its picks are stored in the
 * same record, so the two can't part. A `+` label that came back without its
 * pick would send as plain words that link nothing, with no name for the
 * server to fall back on as an `@` has.
 */

import {
  MAX_MENTION_PICKS,
  mentionPicksIn,
  readMentionPicks,
  type MentionPick,
} from "./mentions";
import { wholeLabelCount, type TaskMentionPick } from "./task-mention";

/** What a draft picked: members from the `@` list, tasks from the `+` list. */
export interface DraftPicks {
  /** Newest first, one per label (`withMentionPick`). */
  readonly people: readonly MentionPick[];
  /** One per pick, in the order made (`withNewTaskPick`). */
  readonly tasks: readonly TaskMentionPick[];
}

/** A draft with nothing picked. */
export const NO_DRAFT_PICKS: DraftPicks = Object.freeze({
  people: Object.freeze([]),
  tasks: Object.freeze([]),
});

/** Whether anything is picked. */
export function hasDraftPicks(picks: DraftPicks): boolean {
  return picks.people.length > 0 || picks.tasks.length > 0;
}

/** Most task picks a stored draft is read with. */
const DRAFT_TASK_PICKS_MAX = MAX_MENTION_PICKS;

/**
 * A stored draft's picks, read leniently: anything that isn't the shape reads
 * as nothing picked, entry by entry, and nothing here throws. So a record
 * from an older build, or one damaged in storage, is a draft of plain words.
 */
export function draftPicksFrom(value: unknown): DraftPicks {
  if (!value || typeof value !== "object") return NO_DRAFT_PICKS;
  const { people, tasks } = value as Record<string, unknown>;
  const readTasks: TaskMentionPick[] = [];
  if (Array.isArray(tasks)) {
    for (const entry of tasks as unknown[]) {
      if (readTasks.length >= DRAFT_TASK_PICKS_MAX) break;
      if (!entry || typeof entry !== "object") continue;
      const { task_id: taskId, label } = entry as Record<string, unknown>;
      if (typeof taskId !== "string" || typeof label !== "string") continue;
      if (!taskId || !label) continue;
      readTasks.push({ task_id: taskId, label });
    }
  }
  const readPeople = readMentionPicks(people);
  if (readPeople.length === 0 && readTasks.length === 0) return NO_DRAFT_PICKS;
  return { people: readPeople, tasks: readTasks };
}

/**
 * The picks `body` still holds, which is what a stored draft keeps: a member
 * whose label is still read as an `@` there (`mentionPicksIn`), and a task
 * whose label still stands whole (`wholeLabelCount`). Where a label stands
 * fewer times than it was picked, the newest picks of it stay, in the order
 * made, as `withNewTaskPick` keeps them.
 */
export function draftPicksIn(body: string, picks: DraftPicks): DraftPicks {
  if (!hasDraftPicks(picks)) return NO_DRAFT_PICKS;
  const room = new Map<string, number>();
  const tasks: TaskMentionPick[] = [];
  for (let i = picks.tasks.length - 1; i >= 0; i--) {
    const pick = picks.tasks[i]!;
    const left = room.get(pick.label) ?? wholeLabelCount(body, pick.label);
    if (left === 0) continue;
    room.set(pick.label, left - 1);
    tasks.unshift({ task_id: pick.task_id, label: pick.label });
  }
  const people = mentionPicksIn(body, picks.people);
  if (people.length === 0 && tasks.length === 0) return NO_DRAFT_PICKS;
  return { people, tasks };
}
