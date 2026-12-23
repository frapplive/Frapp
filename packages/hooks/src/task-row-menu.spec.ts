import { describe, expect, it } from "vitest";
import { taskScreenControls, toTaskRow } from "./task-page";
import {
  beforeTheLine,
  menuWithLines,
  taskQuickDues,
  taskQuickDueSave,
  taskRowMenuGroups,
} from "./task-row-menu";

// Thursday, December 3 2026, noon local.
const NOW = new Date(2026, 11, 3, 12);

function row(extra: Record<string, unknown> = {}) {
  return toTaskRow({
    id: "t1",
    title: "Stack the chairs",
    status: "TODO",
    stored_status: "TODO",
    due_date: "2026-12-05",
    assignee_id: "jordan",
    created_by: "me",
    points_awarded: false,
    point_reward: null,
    proof_kind: "none",
    ...extra,
  })!;
}

describe("taskRowMenuGroups (#8003)", () => {
  it("gives whoever gave a task Nudge on it, and nobody else who isn't an officer", () => {
    const giver = taskScreenControls({
      row: row({ created_by: "me" }),
      viewerId: "me",
      canManage: false,
      toggleRefused: false,
    });
    expect(taskRowMenuGroups(giver)).toEqual([
      ["nudge"],
      ["copyLink", "sendInChat"],
    ]);
    const someone = taskScreenControls({
      row: row({ created_by: "officer" }),
      viewerId: "me",
      canManage: false,
      toggleRefused: false,
    });
    expect(taskRowMenuGroups(someone).flat()).not.toContain("nudge");
  });

  it("never offers Nudge on a done task or the viewer's own", () => {
    const done = taskScreenControls({
      row: row({ status: "COMPLETED", stored_status: "COMPLETED" }),
      viewerId: "me",
      canManage: true,
      toggleRefused: false,
    });
    expect(done.nudge).toBe(false);
    const own = taskScreenControls({
      row: row({ assignee_id: "me" }),
      viewerId: "me",
      canManage: true,
      toggleRefused: false,
    });
    expect(own.nudge).toBe(false);
  });

  it("gives a member their own task's actions and Copy link", () => {
    const task = row({ assignee_id: "me", created_by: "officer" });
    const controls = taskScreenControls({
      row: task,
      viewerId: "me",
      canManage: false,
      toggleRefused: false,
    });
    expect(taskRowMenuGroups(controls)).toEqual([
      ["markDone", "start", "askForMoreTime"],
      ["copyLink", "sendInChat"],
    ]);
  });

  it("gives an officer the changes and the red delete last", () => {
    const controls = taskScreenControls({
      row: row(),
      viewerId: "me",
      canManage: true,
      toggleRefused: false,
    });
    // Nudge leads (#8003); Mark done for them waits with the rare rows,
    // and never more than three groups (R4Menus).
    expect(taskRowMenuGroups(controls)).toEqual([
      ["nudge"],
      [
        "dueDate",
        "reassign",
        "edit",
        "markDoneForThem",
        "duplicate",
        "copyLink",
        "sendInChat",
      ],
      ["delete"],
    ]);
  });

  it("keeps an officer's own task to three groups", () => {
    const controls = taskScreenControls({
      row: row({ assignee_id: "me" }),
      viewerId: "me",
      canManage: true,
      toggleRefused: false,
    });
    const groups = taskRowMenuGroups(controls);
    expect(groups).toHaveLength(3);
    expect(groups[0]?.[0]).toBe("markDone");
    expect(groups[1]).toEqual(
      expect.arrayContaining(["dueDate", "reassign", "edit", "copyLink"]),
    );
    expect(groups[2]).toEqual(["delete"]);
  });

  it("keeps only what acts on every copy for a task given to many", () => {
    const controls = taskScreenControls({
      row: row({ group_id: "g1" }),
      viewerId: "me",
      canManage: true,
      toggleRefused: false,
    });
    expect(taskRowMenuGroups(controls, { group: true }).flat()).toEqual([
      "duplicate",
      "copyLink",
      "deleteForEveryone",
    ]);
  });

  it("draws a line between groups, never at an end", () => {
    expect(menuWithLines([["a"], ["b", "c"]], (key) => key)).toEqual([
      "a",
      "separator",
      "b",
      "c",
    ]);
  });

  it("puts a row last before the first line, or last with none", () => {
    expect(beforeTheLine(["a", "separator", "b"], "x")).toEqual([
      "a",
      "x",
      "separator",
      "b",
    ]);
    expect(beforeTheLine(["a"], "x")).toEqual(["a", "x"]);
    expect(beforeTheLine(["a"], null)).toEqual(["a"]);
  });
});

describe("taskQuickDues", () => {
  it("offers Today, Tomorrow and next Monday", () => {
    expect(taskQuickDues(NOW).map((due) => [due.key, due.day])).toEqual([
      ["today", "2026-12-03"],
      ["tomorrow", "2026-12-04"],
      ["nextWeek", "2026-12-07"],
    ]);
  });

  it("goes a week on from a Monday", () => {
    const monday = new Date(2026, 11, 7, 9);
    expect(taskQuickDues(monday)[2]!.day).toBe("2026-12-14");
  });
});

describe("taskQuickDueSave", () => {
  it("sends the new day as the task form's save", () => {
    const saved = taskQuickDueSave(row(), "2026-12-04", NOW);
    expect(saved).toMatchObject({
      kind: "save",
      scope: "instance",
      body: { due_date: "2026-12-04" },
    });
  });

  it("changes nothing on the day it already has", () => {
    expect(taskQuickDueSave(row(), "2026-12-05", NOW).kind).toBe("unchanged");
  });
});
