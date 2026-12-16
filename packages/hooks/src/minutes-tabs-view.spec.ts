import { describe, expect, it } from "vitest";
import {
  MINUTES_PAGE_COPY,
  MINUTES_TABS,
  type MeetingActionItem,
} from "@repo/validation";
import type {
  MinutesTaskRow,
  PostedMinutes,
  TabbedMinutes,
} from "./event-minutes";
import {
  actionItemFormSeed,
  minutesComingUpMeta,
  minutesRowMakeable,
  minutesTabEntries,
  minutesTabsShown,
  minutesTasksView,
  withDraftActionItem,
} from "./minutes-tabs-view";

/**
 * The meeting tabs' rules both platforms draw (`frapp/events/minutes-tabs`, `minutes-tabs-view.ts`);
 * what each tab looks like is pinned in web's and the phone's own specs.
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
  canMake: false,
  ...over,
});

describe("minutesTabsShown", () => {
  it("drops People only where the chapter shows readers no attendance", () => {
    expect(minutesTabsShown(MINUTES_TABS, null)).not.toContain("people");
    expect(
      minutesTabsShown(MINUTES_TABS, { status: "ready", missed: [], came: [] }),
    ).toEqual(MINUTES_TABS);
  });
});

describe("minutesTabEntries", () => {
  it("counts a draft's action items with nobody on its Tasks tab, and nothing once posted", () => {
    const draft = (nobody: number, tellTo: string[]) =>
      ({
        tabs: MINUTES_TABS,
        editor: {},
        tasks: {
          total: 18,
          nobody: Array.from({ length: nobody }, () => ({})),
          tell: tellTo.map((kind) => ({ to: { kind } })),
        },
      }) as unknown as TabbedMinutes;
    const posted = {
      tabs: MINUTES_TABS,
      tasks: tasks(),
    } as unknown as TabbedMinutes;
    const count = (minutes: TabbedMinutes) =>
      minutesTabEntries(minutes, null).find((entry) => entry.value === "tasks")
        ?.unassigned;
    expect(count(draft(5, ["member", "open"]))).toBe(6);
    expect(count(draft(0, ["member", "channel"]))).toBeNull();
    expect(count(posted)).toBeNull();
  });
});

describe("minutesComingUpMeta", () => {
  it("says a date with an event is on the calendar", () => {
    const date = { date: "2026-12-04", day: "Friday", text: "Formal" };
    expect(minutesComingUpMeta({ ...date, eventId: null })).toBe("Formal");
    expect(minutesComingUpMeta({ ...date, eventId: "e1" })).toBe(
      `Formal · ${MINUTES_PAGE_COPY.onTheCalendar}`,
    );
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

describe("minutesRowMakeable (#6062)", () => {
  it("offers Assign and Make a task on an item never made a task, to whoever may give tasks", () => {
    expect(minutesRowMakeable(row(9, { status: null }), { canMake: true })).toBe(
      true,
    );
    // A member reads it only.
    expect(
      minutesRowMakeable(row(9, { status: null }), { canMake: false }),
    ).toBe(false);
    // Already a task, made here or accepted through Suggested tasks.
    expect(minutesRowMakeable(row(2, { status: "done" }), { canMake: true })).toBe(
      false,
    );
    expect(minutesRowMakeable(row(0), { canMake: true })).toBe(false);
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
