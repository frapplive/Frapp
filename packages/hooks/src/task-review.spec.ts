import { describe, expect, it } from "vitest";
import type { LiveTask } from "./task-card";
import {
  isAwaitingReview,
  taskAwaitsReview,
  taskHandedInLine,
  type TaskReviewer,
} from "./task-review";

// Both instants fall on Nov 4 in UTC and in US zones, so "today" holds wherever this runs.
const NOW = new Date("2026-11-04T12:00:00.000Z");

function submitted(overrides: Partial<LiveTask> = {}): LiveTask {
  return {
    id: "task-1",
    status: "COMPLETED",
    stored_status: "COMPLETED",
    points_awarded: false,
    assignee_id: "user-1",
    subtasks: [],
    due: "2026-11-05",
    point_reward: 10,
    proof_kind: "photo",
    proof_link: null,
    sent_back_at: null,
    sent_back_reason: null,
    completion_note: null,
    completed_at: "2026-11-04T10:00:00.000Z",
    confirmed_at: null,
    photos: [],
    ...overrides,
  };
}

describe("isAwaitingReview", () => {
  it("is a completion with no sign-off yet", () => {
    expect(isAwaitingReview(submitted())).toBe(true);
    expect(
      isAwaitingReview(submitted({ confirmed_at: "2026-11-04T17:00:00.000Z" })),
    ).toBe(false);
    expect(
      isAwaitingReview(
        submitted({ status: "IN_PROGRESS", stored_status: "IN_PROGRESS" }),
      ),
    ).toBe(false);
  });

  it("goes by the stored status, not an OVERDUE display", () => {
    expect(isAwaitingReview(submitted({ status: "OVERDUE" }))).toBe(true);
  });
});

describe("taskHandedInLine (#5732)", () => {
  const nameOf = (id: string) =>
    id === "me" ? "you" : id === "moiz" ? "Moiz Steenhuis" : "Paul Carlson";
  const done = {
    status: "COMPLETED",
    stored_status: "COMPLETED",
    completed_at: "2026-11-04T10:05:00.000Z",
    assignee_id: "moiz",
    sent_back_at: null,
  };

  it("says who marked it done and when", () => {
    expect(taskHandedInLine(done, nameOf, NOW)).toMatch(
      /^Moiz Steenhuis marked it done today at /,
    );
  });

  it("names an officer who marked it done for them", () => {
    expect(
      taskHandedInLine({ ...done, completed_by: "paul" }, nameOf, NOW),
    ).toMatch(/^Paul Carlson marked it done/);
  });

  it("reads You for the viewer, and again on a resubmission", () => {
    expect(
      taskHandedInLine(
        { ...done, completed_by: "me", sent_back_at: "2026-11-03T10:00:00Z" },
        nameOf,
        NOW,
      ),
    ).toMatch(/^You marked it done again today at /);
  });

  it("says nothing while the task is open, as after a take-back", () => {
    expect(
      taskHandedInLine(
        {
          ...done,
          status: "OVERDUE",
          stored_status: "IN_PROGRESS",
          completed_at: null,
        },
        nameOf,
        NOW,
      ),
    ).toBeNull();
  });
});

describe("taskAwaitsReview (#5492, #5513)", () => {
  const officer: TaskReviewer = { viewerId: "me", canManage: true };
  type ReviewTask = Parameters<typeof taskAwaitsReview>[0];
  /** A member's completion of a task the viewer assigned. */
  const done = (overrides: Partial<ReviewTask> = {}): ReviewTask => ({
    assignee_id: "sam",
    stored_status: "COMPLETED",
    confirmed_at: null,
    points_awarded: false,
    point_reward: 10,
    proof_kind: "none",
    ...overrides,
  });
  const awaits = (overrides: Partial<ReviewTask> = {}, who = officer) =>
    taskAwaitsReview(done(overrides), who);

  it("is a member's completion waiting on an officer's sign-off", () => {
    expect(awaits()).toBe(true);
    // A proof task too, which needs a sign-off with no points.
    expect(awaits({ point_reward: null, proof_kind: "photo" })).toBe(true);
  });

  it("is not one the viewer can't or needn't sign off", () => {
    // No tasks:manage, or no viewer yet.
    expect(awaits({}, { viewerId: "me", canManage: false })).toBe(false);
    expect(awaits({}, { viewerId: null, canManage: true })).toBe(false);
    // Their own: the API refuses a self-confirm.
    expect(awaits({ assignee_id: "me" })).toBe(false);
    // Confirmed, paid, not done, or needing no sign-off.
    expect(awaits({ confirmed_at: "2026-11-03T00:00:00.000Z" })).toBe(false);
    expect(awaits({ points_awarded: true })).toBe(false);
    expect(awaits({ stored_status: "TODO" })).toBe(false);
    expect(awaits({ point_reward: null, proof_kind: "none" })).toBe(false);
  });
});
