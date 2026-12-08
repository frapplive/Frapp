import { describe, expect, it } from "vitest";
import { selectEveryonesTasks } from "./board";

function at(year: number, month: number, day: number, hour = 12): Date {
  return new Date(year, month - 1, day, hour, 0, 0, 0);
}

const NOW = at(2026, 8, 17);
const ME = "viewer-1";

function task(overrides: Record<string, unknown> = {}) {
  return {
    id: "t1",
    title: "Submit ride-share list",
    assignee_id: ME,
    status: "TODO",
    stored_status: "TODO",
    due_date: "2026-08-18",
    completed_at: null,
    point_reward: 5,
    points_awarded: false,
    ...overrides,
  };
}

const titles = (rows: { title: string }[]) => rows.map((row) => row.title);

describe("selectEveryonesTasks (#5948)", () => {
  it("survives a payload that is not a list", () => {
    for (const value of [null, undefined, {}, "rows", 7]) {
      expect(selectEveryonesTasks(value, NOW).total).toBe(0);
    }
  });

  it("drops rows that cannot be drawn honestly", () => {
    const board = selectEveryonesTasks(
      [
        task({ id: "keep" }),
        task({ id: undefined, title: "No id" }),
        task({ id: "no-title", title: "" }),
      ],
      NOW,
    );
    expect(board.total).toBe(1);
  });

  it("lists every member's tasks, by the status the server shows", () => {
    const board = selectEveryonesTasks(
      [
        task({ id: "a", title: "Mine to do" }),
        task({
          id: "b",
          title: "Cole's, started",
          assignee_id: "cole",
          status: "IN_PROGRESS",
          stored_status: "IN_PROGRESS",
        }),
        task({
          id: "c",
          title: "Late",
          assignee_id: "sam",
          status: "OVERDUE",
          stored_status: "TODO",
          due_date: "2026-08-15",
        }),
        task({
          id: "d",
          title: "Waiting",
          assignee_id: "sam",
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: "2026-08-16T12:00:00Z",
        }),
      ],
      NOW,
    );
    expect(titles(board.lanes.todo)).toEqual(["Mine to do"]);
    expect(titles(board.lanes.in_progress)).toEqual(["Cole's, started"]);
    expect(titles(board.lanes.overdue)).toEqual(["Late"]);
    expect(titles(board.lanes.completed)).toEqual(["Waiting"]);
    expect(board.total).toBe(4);
  });

  it("keeps a confirmed task a week, then lets it go", () => {
    const confirmed = (id: string, at: string) =>
      task({
        id,
        title: id,
        status: "COMPLETED",
        stored_status: "COMPLETED",
        points_awarded: true,
        completed_at: at,
        confirmed_at: at,
      });
    const board = selectEveryonesTasks(
      [
        confirmed("recent", "2026-08-15T12:00:00Z"),
        confirmed("old", "2026-08-01T12:00:00Z"),
      ],
      NOW,
    );
    expect(titles(board.lanes.confirmed)).toEqual(["recent"]);
  });
});
