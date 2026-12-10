import { describe, expect, it, vi } from "vitest";
import { CHAPTER_LOG_ANY, CHAPTER_LOG_NO_FILTERS } from "./chapter-logs";
import {
  chapterLogsAccess,
  chapterLogsFilterRows,
  chapterLogsFiltersOn,
} from "./chapter-logs-settings";

const PEOPLE = [
  { user_id: "u2", display_name: "Sam Rivera" },
  { user_id: "u1", display_name: "Alex Kim" },
];

describe("Chapter › Logs' filters (3F10, #7452)", () => {
  it("builds Kind, Person and When as filter rows, any first", () => {
    const rows = chapterLogsFilterRows(PEOPLE, CHAPTER_LOG_NO_FILTERS, vi.fn());
    expect(rows.map((row) => row.label)).toEqual(["Kind", "Person", "When"]);
    expect(rows.every((row) => row.anyValue === CHAPTER_LOG_ANY)).toBe(true);
    expect(rows[1]!.options.map((option) => option.label)).toEqual([
      "Anyone",
      "Alex Kim",
      "Sam Rivera",
    ]);
  });

  it("sets one filter and keeps the others", () => {
    const set = vi.fn();
    const rows = chapterLogsFilterRows(
      PEOPLE,
      { ...CHAPTER_LOG_NO_FILTERS, kind: "roles" },
      set,
    );
    rows[1]!.onChange("u1");
    expect(set).toHaveBeenCalledWith({
      ...CHAPTER_LOG_NO_FILTERS,
      kind: "roles",
      person: "u1",
    });
  });

  it("counts the filters that are on", () => {
    expect(chapterLogsFiltersOn(CHAPTER_LOG_NO_FILTERS)).toBe(0);
    expect(
      chapterLogsFiltersOn({
        kind: "roles",
        person: "u1",
        when: CHAPTER_LOG_ANY,
      }),
    ).toBe(2);
  });

  it("reads with chapter-config:view and members:view, the route's two", () => {
    expect(
      chapterLogsAccess(["chapter-config:view", "members:view"]).reads,
    ).toBe(true);
    expect(chapterLogsAccess(["chapter-config:view"]).reads).toBe(false);
  });
});
