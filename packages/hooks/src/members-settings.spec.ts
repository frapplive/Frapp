import { describe, expect, it } from "vitest";
import {
  liveChapterLinks,
  membersPageRows,
  movedList,
  newestPledgeClass,
} from "./members-settings";
import type { InviteListItem } from "./use-invites";

const CONFIG = ["chapter-config:view", "chapter-config:manage"];

describe("membersPageRows", () => {
  it("gives an officer with every grant every row", () => {
    expect(
      membersPageRows({
        permissions: [
          ...CONFIG,
          "members:invite",
          "members:view",
          "roles:manage",
        ],
      }),
    ).toEqual({
      invited: true,
      joinLink: true,
      defaultRole: true,
      fields: true,
      classes: true,
      names: true,
    });
  });

  it("gives each row only to who can change it", () => {
    expect(membersPageRows({ permissions: ["members:invite"] })).toEqual({
      invited: true,
      joinLink: true,
      defaultRole: false,
      fields: false,
      classes: false,
      names: false,
    });
    // The classes take `roles:manage` and the `members:view` their reads do.
    expect(membersPageRows({ permissions: ["roles:manage"] }).classes).toBe(
      false,
    );
    expect(
      membersPageRows({ permissions: ["roles:manage", "members:view"] })
        .classes,
    ).toBe(true);
  });

  it("lists nothing while the grants are unknown, and nothing for a council", () => {
    expect(Object.values(membersPageRows({ permissions: undefined }))).toEqual(
      Array(6).fill(false),
    );
    expect(
      Object.values(membersPageRows({ permissions: ["*"], council: true })),
    ).toEqual(Array(6).fill(false));
  });
});

describe("liveChapterLinks", () => {
  const link = (id: string, status: InviteListItem["status"]) =>
    ({ id, status }) as InviteListItem;

  it("keeps only the links that still work", () => {
    expect(
      liveChapterLinks({
        links: [link("a", "pending"), link("b", "expired")],
        defaultRole: null,
      }).map((each) => each.id),
    ).toEqual(["a"]);
    expect(liveChapterLinks(undefined)).toEqual([]);
  });
});

describe("newestPledgeClass", () => {
  it("is the last of the chapter's list, which runs oldest first", () => {
    expect(
      newestPledgeClass([
        { id: "a", name: "Spring 2026" },
        { id: "b", name: "Fall 2026" },
      ] as never)?.name,
    ).toBe("Fall 2026");
    expect(newestPledgeClass([])).toBeNull();
    expect(newestPledgeClass(undefined)).toBeNull();
  });
});

describe("movedList", () => {
  it("drops the row at from onto to's place", () => {
    expect(movedList(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(movedList(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(movedList(["a"], 3, 0)).toEqual(["a"]);
  });
});
