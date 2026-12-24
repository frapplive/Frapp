/**
 * Up for grabs, a card on the phone's Activity (Paul, 2026-11-18, the Tasks
 * overhaul § 3): open tasks a member in the right set may claim, often for
 * points; the Tasks screen's head until #5948. The lines it and a posting's
 * screen say, pure, so the surfaces only compose; the reads and the
 * optimistic claim are `use-open-tasks.ts`. Imported by path
 * (`@repo/hooks/open-task-lines`), not through the package's index.
 */

import { statusOf } from "@repo/api-sdk";
import { formatDueLabel, formatPoints } from "@repo/formatting";
import type { OpenTask } from "./use-open-tasks";
import {
  DEFAULT_POINT_WORDS,
  NO_BASE_ROLE_ENTRY,
  NO_BASE_ROLE_LABEL,
  openTaskScopeLabel,
  taskWhoAdded,
  taskWhoOf,
  type PointWords,
} from "@repo/validation";

/**
 * The postings the board shows: open ones only, oldest due first as the
 * server sends them. A `tasks:manage` officer is served every open posting
 * (so they can hand one over or take it down), the rest only the ones they
 * may claim; `hidden` drops ones a claim just lost (a 409) while the list
 * reads again.
 */
export function selectOpenTasks(
  data: readonly OpenTask[] | undefined,
  hidden: ReadonlySet<string> = new Set(),
): OpenTask[] {
  return (data ?? []).filter(
    (posting) => posting.status === "open" && !hidden.has(posting.id),
  );
}

/** The posting's due, as the board's rows say it: "Due Friday". */
export function openTaskDue(posting: OpenTask, now: Date): string | null {
  return formatDueLabel(posting.due_at ?? posting.due_date, now);
}

/**
 * The line under a posting's title: "10 points · Philanthropy Committee · Due
 * Friday". The role or group is named for a posting narrowed to one, as the
 * reason this member is seeing it; one open to the chapter, or to people
 * picked by name, needs no such word on a row the member already sees.
 * Points are said in the chapter's word (#7551).
 */
export function openTaskLine(
  posting: OpenTask,
  now: Date,
  words: PointWords = DEFAULT_POINT_WORDS,
): string {
  return [
    posting.point_reward ? formatPoints(posting.point_reward, words) : null,
    (posting.scope === "role" || posting.scope === "group") &&
    posting.scope_name
      ? posting.scope_name
      : null,
    openTaskDue(posting, now),
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Who may claim it, in full, for its screen: "Anyone in the chapter",
 * "Someone in Philanthropy Committee", "One of Sam, Alex and 3 others", or
 * the chapter with whom it adds, "Anyone in the chapter, Alumni" (#8816;
 * a role `roleNameOf` has no name for goes unsaid).
 */
export function openTaskWho(
  posting: OpenTask,
  nameOf: (userId: string) => string,
  roleNameOf: (roleId: string) => string | null = () => null,
): string {
  const who = taskWhoOf(posting);
  const added =
    who?.kind === "someone" && who.target.kind === "chapter"
      ? taskWhoAdded(who.target).flatMap(
          (entry) =>
            (entry === NO_BASE_ROLE_ENTRY
              ? NO_BASE_ROLE_LABEL
              : roleNameOf(entry)) ?? [],
        )
      : [];
  return openTaskScopeLabel(
    posting,
    posting.scope === "people"
      ? (posting.scope_user_ids ?? []).map(
          (userId) => nameOf(userId).split(/\s+/)[0] ?? nameOf(userId),
        )
      : undefined,
    added,
  );
}

/** Whether a claim lost to another member's (the API's 409). */
export function claimLost(error: unknown): boolean {
  return statusOf(error) === 409;
}

/** The new task's id, off a claim's or an assignment's answer. */
export function claimedTaskId(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const id = (data as { id?: unknown }).id;
  return typeof id === "string" ? id : null;
}

/** Said when Give it back didn't land. */
export const RELEASE_FAILED = "Couldn't give that task back.";
