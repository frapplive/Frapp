import { describe, expect, it } from "vitest";
import { tasksRedirectPath } from "./task-links";

describe("tasksRedirectPath", () => {
  it("keeps a task, a group, New and a posting on the way to Activity", () => {
    expect(
      tasksRedirectPath({ task: "t1", group: "g1", new: "1", other: "x" }),
    ).toBe("/activity?task=t1&group=g1&new=1");
    // #7713: Activity sends a posting on to its row in Calendar.
    expect(tasksRedirectPath({ posting: "p1" })).toBe("/activity?posting=p1");
    expect(tasksRedirectPath({})).toBe("/activity");
  });
});
