import { describe, expect, it } from "vitest";
import { comingUpTracking, sameDayEvent } from "./coming-up-tracking";

const noon = (day: string) => new Date(`${day}T12:00:00`).toISOString();

const task = (
  over: Partial<{
    id: string;
    title: string;
    due_date: string;
    assignee_id: string;
    group_id: string | null;
  }>,
) => ({
  id: "t",
  title: "Something else",
  due_date: "2026-11-21",
  assignee_id: "u1",
  group_id: null,
  ...over,
});

describe("comingUpTracking", () => {
  const dates = [
    { date: "2026-12-06", text: "Winter formal at the Hilton" },
    { date: "2026-11-21", text: "Dues to the treasurer" },
  ];

  it("finds the event on that day that shares the date's words", () => {
    const [formal, dues] = comingUpTracking(dates, {
      events: [
        { id: "e0", name: "Chapter Meeting", start_time: noon("2026-12-06") },
        { id: "e1", name: "Formal", start_time: noon("2026-12-06") },
        { id: "e2", name: "Winter Formal", start_time: noon("2026-12-07") },
        { id: "e3", name: "Treasurer office hours", start_time: "nope" },
      ],
      tasks: [],
    });
    expect(formal!.event?.id).toBe("e1");
    expect(dues!.event).toBeNull();
  });

  it("takes a task due that day about the same thing, however it is worded", () => {
    const [, dues] = comingUpTracking(dates, {
      events: [],
      tasks: [
        task({ id: "a", title: "Collect dues from brothers" }),
        task({ id: "b", title: "Order pledge pins" }),
        task({ id: "c", title: "Dues", due_date: "2026-11-22" }),
      ],
    });
    expect(dues!.tasks.map((t) => t.id)).toEqual(["a"]);
  });

  it("counts a task for several people once, with how many it went to", () => {
    const [, dues] = comingUpTracking(dates, {
      events: [],
      tasks: [
        task({ id: "a", title: "Pay dues", group_id: "g" }),
        task({ id: "b", title: "Pay dues", group_id: "g", assignee_id: "u2" }),
        task({ id: "c", title: "Pay dues", group_id: "g", assignee_id: "u3" }),
      ],
    });
    expect(dues!.tasks).toHaveLength(1);
    expect(dues!.tasks[0]!.people).toBe(3);
  });
});

describe("sameDayEvent (#8159)", () => {
  const events = [
    { id: "rush", name: "Rush event", start_time: noon("2026-12-12") },
    { id: "night", name: "Rush postering night", start_time: noon("2026-12-12") },
    { id: "other", name: "Rush postering night", start_time: noon("2026-12-13") },
    { id: "bad", name: "Rush postering night", start_time: "nope" },
  ];
  it("picks that day's event sharing the most words", () => {
    expect(
      sameDayEvent("Rush postering night", "2026-12-12", events)?.id,
    ).toBe("night");
  });
  it("is null with no event that day, or none sharing a word", () => {
    expect(sameDayEvent("Rush postering night", "2026-12-14", events)).toBeNull();
    expect(sameDayEvent("Pledge pins", "2026-12-12", events)).toBeNull();
  });
});
