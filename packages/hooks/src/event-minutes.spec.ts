import { describe, expect, it } from "vitest";
import type { MeetingActionItem } from "@repo/validation";
import {
  filterMinutesTasks,
  minutesPeopleOf,
  minutesTasksOf,
} from "./event-minutes";
import type { EventPage, EventPagePerson } from "./event-page";
import type { MeetingActionItemTask } from "./use-meetings";

const ME = "11111111-1111-4111-8111-111111111111";
const YOU = "22222222-2222-4222-8222-222222222222";
const THEM = "33333333-3333-4333-8333-333333333333";

const NAMES: Record<string, string> = { [ME]: "Ada", [YOU]: "Ben", [THEM]: "Cy" };
const nameOf = (id: string) => NAMES[id] ?? "Member";
const now = new Date(2026, 11, 9, 12);

const item = (
  text: string,
  patch: Partial<MeetingActionItem> = {},
): MeetingActionItem => ({
  text,
  owner_user_id: null,
  due_date: null,
  ...patch,
});

const mark = (
  index: number,
  status: MeetingActionItemTask["status"],
  who: Partial<MeetingActionItemTask["who"]> = {},
  patch: Partial<MeetingActionItemTask> = {},
): MeetingActionItemTask => ({
  index,
  done: status === "done",
  group: null,
  who: { audience: null, audience_name: null, assignee_ids: [], ...who },
  status,
  task: null,
  ...patch,
});

describe("minutesTasksOf", () => {
  const items = [
    item("Book the hall", { owner_user_id: YOU, due_date: "2026-12-12" }),
    item("Order shirts", { owner_user_id: ME }),
    item("Clean the kitchen"),
    item("Send the budget", { owner_user_id: THEM, due_date: "2026-12-01" }),
  ];
  const marks = new Map([
    [0, mark(0, "todo", { assignee_ids: [YOU] })],
    [1, mark(1, "done", { assignee_ids: [ME] }, { task: { id: "t1", who: { audience: null, audience_name: null, assignee_ids: [ME] } } })],
    [3, mark(3, "overdue", { assignee_ids: [THEM] })],
  ]);
  const tasks = minutesTasksOf({ items, marks, viewerId: ME, nameOf, now });

  it("splits open, done and the items that never became tasks", () => {
    expect(tasks.open.map((row) => row.title)).toEqual([
      "Send the budget",
      "Book the hall",
    ]);
    expect(tasks.overdue).toBe(1);
    expect(tasks.done.map((row) => row.title)).toEqual(["Order shirts"]);
    expect(tasks.notTasks.map((row) => row.title)).toEqual(["Clean the kitchen"]);
    expect(tasks.mine).toBe(1);
  });

  it("words each row as the minutes' checklist does", () => {
    expect(tasks.open[0]).toMatchObject({
      status: "overdue",
      meta: "Cy · Overdue",
      faces: [THEM],
      taskId: null,
    });
    expect(tasks.open[1]!.meta).toMatch(/^Ben · Due /);
    expect(tasks.notTasks[0]).toMatchObject({
      status: null,
      meta: "Nobody named yet · Not a task",
      faces: [],
    });
  });

  it("opens a task only when the marks carry its id", () => {
    expect(tasks.done[0]!.taskId).toBe("t1");
  });

  it("says how far a task for everyone has got", () => {
    const group = minutesTasksOf({
      items: [item("Bring a can")],
      marks: new Map([
        [0, mark(0, "todo", { audience: "everyone" }, { group: { done: 1, total: 4 } })],
      ]),
      viewerId: ME,
      nameOf,
      now,
    });
    expect(group.open[0]!.meta).toBe("Everyone · 1 of 4 done");
  });

  it("names whoever an item that isn't a task names, and its day", () => {
    const loose = minutesTasksOf({
      items: [
        item("Book the band", { assignee_ids: [YOU, THEM], due_date: "2026-12-12" }),
        item("Bring a chair", { audience: "invited" }),
      ],
      marks: new Map(),
      viewerId: YOU,
      nameOf,
      now,
    });
    expect(loose.notTasks[0]!.meta).toMatch(/^Ben and Cy · Due .* · Not a task$/);
    expect(loose.notTasks[0]!.faces).toEqual([YOU, THEM]);
    expect(loose.notTasks[1]!.meta).toBe("Everyone · Not a task");
    expect(loose.total).toBe(2);
  });
});

describe("minutesTasksOf's order and faces", () => {
  it("puts overdue first even when its day is later, and draws the task's people", () => {
    const tasks = minutesTasksOf({
      items: [
        item("Early to-do", { owner_user_id: ME, due_date: "2026-12-10" }),
        item("Late overdue", { owner_user_id: ME, due_date: "2026-12-20" }),
      ],
      marks: new Map([
        [0, mark(0, "todo", { assignee_ids: [ME] })],
        // Reassigned since the minutes: the faces are the task's, not the owner's.
        [1, mark(1, "overdue", { assignee_ids: [YOU, THEM] })],
      ]),
      viewerId: null,
      nameOf,
      now,
    });
    expect(tasks.open.map((row) => row.title)).toEqual(["Late overdue", "Early to-do"]);
    expect(tasks.open[0]!.faces).toEqual([YOU, THEM]);
  });
});

describe("filterMinutesTasks' recount", () => {
  it("counts only the reader's own overdue under Mine", () => {
    const tasks = minutesTasksOf({
      items: [item("Theirs late"), item("Mine on time", { owner_user_id: ME })],
      marks: new Map([
        [0, mark(0, "overdue", { assignee_ids: [YOU] })],
        [1, mark(1, "todo", { assignee_ids: [ME] })],
      ]),
      viewerId: ME,
      nameOf,
      now,
    });
    expect(tasks.overdue).toBe(1);
    expect(filterMinutesTasks(tasks, "mine").overdue).toBe(0);
  });
});

describe("filterMinutesTasks", () => {
  const tasks = minutesTasksOf({
    items: [
      item("Mine open", { owner_user_id: ME }),
      item("Theirs open", { owner_user_id: YOU }),
      item("Mine done", { owner_user_id: ME }),
    ],
    marks: new Map([
      [0, mark(0, "overdue", { assignee_ids: [ME] })],
      [1, mark(1, "todo", { assignee_ids: [YOU] })],
      [2, mark(2, "done", { assignee_ids: [ME] })],
    ]),
    viewerId: ME,
    nameOf,
    now,
  });

  it("keeps everything for Everyone's", () => {
    expect(filterMinutesTasks(tasks, "all")).toBe(tasks);
  });

  it("keeps only the reader's own for Mine, recounting overdue", () => {
    const mine = filterMinutesTasks(tasks, "mine");
    expect(mine.open.map((row) => row.title)).toEqual(["Mine open"]);
    expect(mine.overdue).toBe(1);
    expect(mine.done.map((row) => row.title)).toEqual(["Mine done"]);
    expect(mine.mine).toBe(2);
  });
});

type Ready = Extract<EventPage, { status: "ready" }>;

const person = (
  userId: string,
  patch: Partial<EventPagePerson> = {},
): EventPagePerson => ({
  userId,
  name: nameOf(userId),
  avatarUrl: null,
  came: false,
  late: false,
  excused: false,
  ...patch,
});

const page = (patch: Partial<Ready>): Ready =>
  ({
    phase: "past",
    attendanceAction: null,
    cameLine: null,
    people: null,
    ...patch,
  }) as Ready;

describe("minutesPeopleOf", () => {
  it("sorts the roster into who came and who didn't, for the taker", () => {
    const people = minutesPeopleOf({
      page: page({
        attendanceAction: "Edit attendance",
        cameLine: "2 of 4 came",
        people: {
          kind: "roster",
          count: "4 required",
          rows: [
            person(ME, { came: true }),
            person(YOU, { came: true, late: true }),
            person(THEM, { excused: true }),
            person("x", { name: "Dee" }),
          ],
        },
      }),
      attendees: null,
      nameOf,
      avatarOf: () => null,
    });
    if (people?.status !== "ready") throw new Error("not ready");
    expect(people.came.map((p) => [p.name, p.status])).toEqual([
      ["Ada", "here"],
      ["Ben", "late"],
    ]);
    expect(people.missed.map((p) => [p.name, p.status])).toEqual([
      ["Cy", "excused"],
      ["Dee", "absent"],
    ]);
    expect(people.edit).toEqual({ came: "2 of 4 came", action: "Edit attendance" });
  });

  it("reads the minutes' check-ins for everyone else, with no Edit", () => {
    const people = minutesPeopleOf({
      page: page({
        people: { kind: "invitees", count: "3 people", rows: [person(ME)] },
      }),
      attendees: { present: [YOU], late: [ME], excused: [THEM] },
      nameOf,
      avatarOf: () => null,
    });
    if (people?.status !== "ready") throw new Error("not ready");
    expect(people.came.map((p) => [p.name, p.status])).toEqual([
      ["Ada", "late"],
      ["Ben", "here"],
    ]);
    expect(people.missed.map((p) => [p.name, p.status])).toEqual([
      ["Cy", "excused"],
    ]);
    expect(people.edit).toBeNull();
  });

  it("reads the check-ins in the roll call's order when given one (#6529)", () => {
    // Ben holds the oldest place, then Ada.
    const place: Record<string, number> = { [YOU]: 1, [ME]: 2 };
    const people = minutesPeopleOf({
      page: page({
        people: { kind: "invitees", count: "3 people", rows: [person(ME)] },
      }),
      attendees: { present: [YOU], late: [ME], excused: [THEM] },
      nameOf,
      avatarOf: () => null,
      order: (a, b) => (place[a.user_id] ?? 9) - (place[b.user_id] ?? 9),
    });
    if (people?.status !== "ready") throw new Error("not ready");
    expect(people.came.map((p) => p.name)).toEqual(["Ben", "Ada"]);
  });

  it("waits for the taker's roster rather than show the check-ins", () => {
    expect(
      minutesPeopleOf({
        page: page({ attendanceAction: "Edit attendance", people: null }),
        attendees: { present: [ME], late: [], excused: [] },
        nameOf,
        avatarOf: () => null,
      }),
    ).toEqual({ status: "waiting" });
  });

  it("has no People tab where the chapter shows readers no attendance", () => {
    expect(
      minutesPeopleOf({
        page: page({}),
        attendees: null,
        nameOf,
        avatarOf: () => null,
      }),
    ).toBeNull();
  });
});
