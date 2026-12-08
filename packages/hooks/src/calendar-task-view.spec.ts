import { describe, expect, it } from "vitest";
import type { OpenTask } from "./use-open-tasks";
import { calendarTaskView, taskViewScopes } from "./calendar-task-view";
import { readTaskRows } from "./task-page";

// Thursday, December 3, at noon, from local parts.
const NOW = new Date(2026, 11, 3, 12, 0);
const pad = (value: number) => String(value).padStart(2, "0");
const day = (offset: number) => {
  const d = new Date(2026, 11, 3 + offset, 12, 0);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

function read(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    title: `Task ${id}`,
    status: "TODO",
    stored_status: "TODO",
    due_date: day(2),
    assignee_id: "me",
    created_by: "officer",
    points_awarded: false,
    point_reward: null,
    proof_kind: "none",
    ...extra,
  };
}

function posting(id: string, extra: Partial<OpenTask> = {}): OpenTask {
  return {
    id,
    title: `Posting ${id}`,
    status: "open",
    scope: "chapter",
    created_by: "officer",
    due_date: day(3),
    viewer_can_claim: true,
    ...extra,
  } as OpenTask;
}

function view(
  scope: "mine" | "given" | "chapter",
  tasks: Record<string, unknown>[],
  open: OpenTask[] = [],
  canManage = false,
) {
  return calendarTaskView({
    tasks: readTaskRows(tasks),
    open,
    scope,
    viewerId: "me",
    canManage,
    nameOf: (id) => id,
    now: NOW,
  });
}

describe("Calendar's Tasks view (#7004)", () => {
  it("offers Given by you to an officer only", () => {
    expect(taskViewScopes(false).map((s) => s.value)).toEqual([
      "mine",
      "chapter",
    ]);
    expect(taskViewScopes(true).map((s) => s.value)).toEqual([
      "mine",
      "given",
      "chapter",
    ]);
  });

  it("files a member's own open tasks by when they're due, handed-in ones after, Up for grabs last", () => {
    const sections = view(
      "mine",
      [
        read("late", { status: "OVERDUE", due_date: day(-2) }),
        read("today", { due_date: day(0) }),
        read("later", { due_date: day(20) }),
        read("undated", { due_date: null }),
        read("handed", {
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: new Date(2026, 11, 2).toISOString(),
          proof_kind: "photo",
        }),
        read("someone", { assignee_id: "other" }),
      ],
      [posting("o-1"), posting("o-2", { viewer_can_claim: false })],
    );
    expect(sections.map((s) => s.title)).toEqual([
      "Overdue",
      "Today",
      "Later",
      "No due date",
      "Waiting on an officer",
      "Up for grabs",
    ]);
    expect(sections.at(-1)!.rows).toHaveLength(1);
  });

  it("gives the tick only to one's own task that needs no proof", () => {
    const rows = view("mine", [
      read("plain"),
      read("photo", { proof_kind: "photo" }),
    ]).flatMap((s) => s.rows);
    const tick = (id: string) =>
      rows.find((r) => r.kind === "task" && r.taskId === id);
    expect(tick("plain")).toMatchObject({ tick: expect.anything() });
    expect(tick("photo")).toMatchObject({ tick: null });
  });

  it("shows a member nothing but Up for grabs under Whole chapter (Paul, #7004)", () => {
    const sections = view(
      "chapter",
      [read("mine")],
      [posting("o-1"), posting("o-2", { viewer_can_claim: false })],
    );
    expect(sections.map((s) => s.title)).toEqual(["Up for grabs"]);
    expect(sections[0]!.rows).toHaveLength(1);
  });

  it("leads an officer's view with what waits on them, and folds a group into one row", () => {
    const group = {
      id: "g-1",
      audience: "people",
      total: 3,
      done: 1,
      confirmed: 0,
    };
    const sections = view(
      "given",
      [
        read("done", {
          assignee_id: "jordan",
          created_by: "me",
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: new Date(2026, 11, 3, 0).toISOString(),
          proof_kind: "photo",
        }),
        ...["a", "b", "c"].map((who) =>
          read(`g-${who}`, {
            assignee_id: who,
            created_by: "me",
            group_id: "g-1",
            group,
          }),
        ),
      ],
      [posting("mine-posted", { created_by: "me" }), posting("theirs")],
      true,
    );
    expect(sections.map((s) => s.title)).toEqual([
      "Waiting on you",
      "Open",
      "Up for grabs",
    ]);
    const open = sections[1]!;
    expect(open.rows).toHaveLength(1);
    expect(open.rows[0]).toMatchObject({
      kind: "group",
      faces: ["a", "b", "c"],
    });
    expect(open.rows[0]!.kind === "group" && open.rows[0]!.meta).toMatch(
      /3 people · 1 done/,
    );
    expect(sections[2]!.rows).toHaveLength(1);
  });

  it("lists sixty open tasks, all of them, for the view to page", () => {
    const sections = view(
      "chapter",
      Array.from({ length: 60 }, (_, i) =>
        read(`t${i}`, { assignee_id: `m${i}` }),
      ),
      [],
      true,
    );
    expect(sections.flatMap((s) => s.rows)).toHaveLength(60);
  });
});
