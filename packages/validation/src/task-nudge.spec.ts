import { describe, expect, it } from "vitest";
import {
  mayNudgeTask,
  nudgedRecently,
  TASK_NUDGE_WINDOW_SECONDS,
  taskNudgeBody,
  taskNudgeTitle,
} from "./task-nudge";

const open = {
  assigneeId: "member",
  createdBy: "giver",
  done: false,
  lastNudgedAt: null,
};

describe("mayNudgeTask (#8003)", () => {
  it("lets whoever gave it and an officer nudge, never the assignee", () => {
    expect(mayNudgeTask(open, "giver", false)).toBe(true);
    expect(mayNudgeTask(open, "officer", true)).toBe(true);
    expect(mayNudgeTask(open, "someone", false)).toBe(false);
    expect(mayNudgeTask(open, "member", true)).toBe(false);
  });

  it("leaves a done task, an unassigned one and a signed-out viewer alone", () => {
    expect(mayNudgeTask({ ...open, done: true }, "giver", true)).toBe(false);
    expect(mayNudgeTask({ ...open, assigneeId: null }, "giver", true)).toBe(
      false,
    );
    expect(mayNudgeTask(open, null, true)).toBe(false);
  });
});

describe("nudgedRecently (#8003)", () => {
  const now = Date.parse("2026-12-15T12:00:00Z");
  it("holds Nudge for a day after any nudge", () => {
    expect(nudgedRecently(null, now)).toBe(false);
    expect(nudgedRecently("2026-12-15T01:00:00Z", now)).toBe(true);
    expect(
      nudgedRecently(
        new Date(now - TASK_NUDGE_WINDOW_SECONDS * 1000).toISOString(),
        now,
      ),
    ).toBe(false);
    expect(nudgedRecently("not a date", now)).toBe(false);
  });
});

describe("the nudge push (#8003)", () => {
  it("names the sender, and the task or how many more", () => {
    expect(taskNudgeTitle("Alex")).toBe("Alex nudged you");
    expect(taskNudgeTitle(null)).toBe("Someone nudged you");
    expect(taskNudgeBody(["Clean the kitchen"])).toBe("Clean the kitchen");
    expect(taskNudgeBody(["Clean the kitchen", "Order shirts", "Book DJ"])).toBe(
      "Clean the kitchen and 2 more",
    );
  });
});
