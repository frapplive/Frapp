import { describe, expect, it } from "vitest";
import { MINUTES_PAGE_COPY, type MeetingActionItem } from "@repo/validation";
import type { MinutesTaskRow, PostedMinutes } from "./event-minutes";
import {
  actionItemFormSeed,
  minutesPageRows,
  minutesTasksView,
  withDraftActionItem,
} from "./minutes-page";

/**
 * A meeting's page and its parts (`minutes-page.ts`), as both apps draw them;
 * what each looks like is pinned in web's and the phone's own specs.
 */

const row = (
  index: number,
  over: Partial<MinutesTaskRow> = {},
): MinutesTaskRow => ({
  index,
  title: `Item ${index}`,
  meta: "",
  status: "todo",
  faces: [],
  mine: false,
  taskId: null,
  item: { text: `Item ${index}`, owner_user_id: null, due_date: null },
  makeable: false,
  ...over,
});

type ReadyTasks = Extract<PostedMinutes["tasks"], { status: "ready" }>;

const tasks = (over: Partial<ReadyTasks> = {}): ReadyTasks => ({
  status: "ready",
  open: [row(0, { mine: true }), row(1, { status: "overdue" })],
  overdue: 1,
  done: [row(2, { status: "done" })],
  notTasks: [],
  mine: 1,
  total: 3,
  ...over,
});

describe("minutesPageRows", () => {
  const parts = [
    { part: "tasks" as const, label: "Tasks", count: "2" },
    { part: "transcript" as const, label: "Transcript", count: null },
  ];

  it("ends with the agenda, then People where nothing else opens it", () => {
    const shown = (agenda: boolean, people: boolean) =>
      minutesPageRows(parts, { agenda, people }).map((row) => row.part);
    expect(shown(true, true)).toEqual([
      "tasks",
      "transcript",
      "agenda",
      "people",
    ]);
    expect(shown(false, false)).toEqual(["tasks", "transcript"]);
  });
});

describe("minutesTasksView", () => {
  it("counts the overdue on Open, and puts the Filter there while the reader has tasks", () => {
    const { sections, options } = minutesTasksView(tasks(), "all");
    expect(sections.map((section) => section.key)).toEqual([
      "open",
      "done",
      "not-tasks",
    ]);
    expect(sections[0]).toMatchObject({
      count: `2 · ${MINUTES_PAGE_COPY.tasks.overdue(1)}`,
      filterable: true,
    });
    expect(sections.slice(1).every((section) => !section.filterable)).toBe(
      true,
    );
    expect(options.map((option) => option.count)).toEqual([3, 1]);
  });

  it("keeps only the reader's own under Mine, and offers no Filter without any", () => {
    const mine = minutesTasksView(tasks(), "mine").sections[0];
    expect(mine?.rows.map((entry) => entry.index)).toEqual([0]);
    expect(mine?.count).toBe(1);
    expect(
      minutesTasksView(tasks({ mine: 0 }), "all").sections[0]?.filterable,
    ).toBe(false);
  });
});

describe("where All or Mine stands", () => {
  const heads = (over: Partial<ReadyTasks>, filter: "all" | "mine" = "all") =>
    minutesTasksView(tasks(over), filter)
      .sections.filter((section) => section.filterable)
      .map((section) => section.key);

  it("heads the first list there is, so none stands over an empty Open", () => {
    expect(heads({ open: [] })).toEqual(["done"]);
    expect(heads({ open: [], done: [], notTasks: [row(3)] })).toEqual([
      "not-tasks",
    ]);
  });

  it("stays on Open when none is left, so Mine can be left again", () => {
    expect(heads({ open: [], done: [row(2)] }, "mine")).toEqual(["open"]);
  });
});

describe("withDraftActionItem", () => {
  const items = [
    { text: "a" },
    { text: "b" },
    { text: "c" },
  ] as MeetingActionItem[];

  it("changes only the item at its index", () => {
    expect(
      withDraftActionItem(items, 1, (item) => ({ ...item, text: "B" })).map(
        (item) => item.text,
      ),
    ).toEqual(["a", "B", "c"]);
  });

  it("removes the item where the change gives null", () => {
    expect(
      withDraftActionItem(items, 0, () => null).map((item) => item.text),
    ).toEqual(["b", "c"]);
  });
});

describe("actionItemFormSeed (#6062)", () => {
  it("opens Make a task on the item's name, the people the minutes named and their day", () => {
    expect(
      actionItemFormSeed({
        text: "Book the bus for the retreat",
        owner_user_id: null,
        assignee_ids: ["u-1", "u-2"],
        due_date: "2026-12-18",
      }),
    ).toEqual({
      title: "Book the bus for the retreat",
      description: null,
      assigneeIds: ["u-1", "u-2"],
      due: "2026-12-18",
    });
  });

  it("opens on the one owner, and on nobody for an item for everyone invited", () => {
    expect(
      actionItemFormSeed({ text: "Call", owner_user_id: "u-3", due_date: null })
        .assigneeIds,
    ).toEqual(["u-3"]);
    expect(
      actionItemFormSeed({
        text: "Bring a dish",
        owner_user_id: null,
        audience: "invited",
        due_date: null,
      }).assigneeIds,
    ).toEqual([]);
  });
});
