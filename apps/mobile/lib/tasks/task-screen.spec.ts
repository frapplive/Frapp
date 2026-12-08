import { afterEach, describe, expect, it, vi } from "vitest";
import { Alert } from "react-native";
import {
  currentItemMenu,
  dismissItemMenu,
  pickItemMenuAction,
} from "@/components/item-actions-menu";
import { toTaskRow, type TaskRowModel } from "@repo/hooks/task-page";
import { confirmTaskDelete } from "./task-screen";
import {
  DEFAULT_DUE_CHOICE,
  duplicateWho,
  taskDuplicateOf,
} from "./create-task";

const NOW = new Date(2026, 10, 18, 12, 0);

function row(overrides: Record<string, unknown> = {}): TaskRowModel {
  return toTaskRow({
    id: "t1",
    title: "Sweep the porch",
    created_by: "officer",
    assignee_id: "me",
    status: "TODO",
    stored_status: "TODO",
    due_date: "2026-11-20",
    point_reward: 5,
    points_awarded: false,
    proof_kind: "none",
    created_at: new Date(2026, 10, 16, 9, 0).toISOString(),
    ...overrides,
  })!;
}

describe("duplicateWho: a tier's task (#5473)", () => {
  it("goes to the same tier, a copy each", () => {
    const copy = row({
      group_id: "g1",
      group: {
        audience: "tier",
        target_id: "t-exec",
        target_name: "Exec board",
        total: 4,
        done: 0,
        confirmed: 0,
      },
    });
    expect(duplicateWho(copy, [])).toEqual({
      kind: "each",
      target: { kind: "tier", id: "t-exec" },
    });
  });

  it("keeps who it is from", () => {
    expect(
      taskDuplicateOf(row({ followed_by: "role:pres" }), [], NOW).followedBy,
    ).toBe("role:pres");
  });
});

describe("taskDuplicateOf (#5492)", () => {
  it("copies the words, points, proof, steps and who, as a new task", () => {
    const prefill = taskDuplicateOf(
      row({
        description: "Mop too.",
        proof_kind: "photo",
        subtasks: [
          { id: "s1", title: "Sweep", done: true },
          { id: "s2", title: "Mop", done: false },
        ],
      }),
      [],
      NOW,
    );
    expect(prefill).toEqual({
      title: "Sweep the porch",
      description: "Mop too.",
      who: { kind: "person", userId: "me" },
      pointsInput: "5",
      proofKind: "photo",
      subtasks: ["Sweep", "Mop"],
      due: { kind: "date", date: "2026-11-20" },
      dueTime: null,
      followedBy: null,
    });
  });

  it("falls back to Today for a day that has gone", () => {
    expect(
      taskDuplicateOf(row({ due_date: "2026-11-01" }), [], NOW).due,
    ).toEqual(DEFAULT_DUE_CHOICE);
  });

  it("keeps a task with no due date undated (#5761)", () => {
    const prefill = taskDuplicateOf(row({ due_date: null }), [], NOW);
    expect(prefill.due).toEqual({ kind: "none" });
    expect(prefill.dueTime).toBeNull();
  });

  it("keeps today but drops a time already passed, so New task opens ready to create", () => {
    // NOW is noon on Nov 18; due at 9 that morning, and at 6 that evening.
    const at = (hour: number) => new Date(2026, 10, 18, hour, 0).toISOString();
    const passed = taskDuplicateOf(
      row({ due_date: "2026-11-18", due_at: at(9) }),
      [],
      NOW,
    );
    expect(passed.due).toEqual({ kind: "date", date: "2026-11-18" });
    expect(passed.dueTime).toBeNull();
    const ahead = taskDuplicateOf(
      row({ due_date: "2026-11-18", due_at: at(18) }),
      [],
      NOW,
    );
    expect(ahead.dueTime).toBe("18:00");
  });

  it("sends a group's copy to the group again", () => {
    const everyone = row({
      group_id: "g1",
      group: { audience: "everyone", total: 3, done: 0, confirmed: 0 },
    });
    expect(duplicateWho(everyone, [])).toEqual({
      kind: "each",
      target: { kind: "chapter" },
    });
    const role = row({
      group_id: "g1",
      group: { audience: "role", target_id: "r1", total: 3 },
    });
    expect(duplicateWho(role, [])).toEqual({
      kind: "each",
      target: { kind: "role", id: "r1" },
    });
    const people = row({
      group_id: "g1",
      group: { audience: "people", total: 2 },
    });
    expect(
      duplicateWho(people, [
        row({ id: "a", assignee_id: "u1", group_id: "g1" }),
        row({ id: "b", assignee_id: "u2", group_id: "g1" }),
      ]),
    ).toEqual({
      kind: "each",
      target: { kind: "people", userIds: ["u1", "u2"] },
    });
  });
});

describe("Delete on a repeating task (#5119)", () => {
  afterEach(() => {
    dismissItemMenu();
  });
  const series = {
    recurrence_rule: "FREQ=WEEKLY;BYDAY=MO;TZID=America/New_York",
    next_due_date: "2026-11-30",
    ended: false,
  };
  type Button = { text: string; onPress?: () => void };
  const buttonsOf = () =>
    vi.mocked(Alert.alert).mock.calls.at(-1)![2] as Button[];

  it("asks This task only or All upcoming tasks, both red, and hands back the scope", async () => {
    vi.mocked(Alert.alert).mockClear();
    const picked: string[] = [];
    confirmTaskDelete(row({ series }), false, (scope) => picked.push(scope));
    expect(Alert.alert).not.toHaveBeenCalled();
    const menu = currentItemMenu()!;
    expect(menu.title).toBe("Delete a repeating task");
    expect(
      menu.actions.map((action) => [action.label, !!action.destructive]),
    ).toEqual([
      ["This task only", true],
      ["All upcoming tasks", true],
    ]);
    pickItemMenuAction("All upcoming tasks");
    await Promise.resolve();
    confirmTaskDelete(row({ series }), false, (scope) => picked.push(scope));
    pickItemMenuAction("This task only");
    await Promise.resolve();
    expect(picked).toEqual(["series", "instance"]);
  });

  it("deletes nothing when the repeating task's question is dismissed", async () => {
    const picked: string[] = [];
    confirmTaskDelete(row({ series }), false, (scope) => picked.push(scope));
    dismissItemMenu();
    await Promise.resolve();
    expect(currentItemMenu()).toBeNull();
    expect(picked).toEqual([]);
  });

  it("asks the plain question for a task that doesn't repeat, or a stopped series", () => {
    for (const task of [row(), row({ series: { ...series, ended: true } })]) {
      vi.mocked(Alert.alert).mockClear();
      const picked: string[] = [];
      confirmTaskDelete(task, false, (scope) => picked.push(scope));
      expect(vi.mocked(Alert.alert).mock.calls.at(-1)![0]).toBe(
        'Delete "Sweep the porch"?',
      );
      buttonsOf().find((b) => b.text === "Delete task")!.onPress!();
      expect(picked).toEqual(["instance"]);
    }
  });
});
