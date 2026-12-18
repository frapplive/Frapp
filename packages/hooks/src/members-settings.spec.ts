import { describe, expect, it, vi } from "vitest";
import {
  liveChapterLinks,
  membersPageRows as pageRows,
  movedList,
  newestPledgeClass,
} from "./members-settings";
import type { InviteListItem } from "./use-invites";

const CONFIG = ["chapter-config:view", "chapter-config:manage"];

// As `useSettingsPages` builds it: the new Settings, where the classes row
// lives since today's Pledge class pages went (#6529).
const membersPageRows = (ctx: Parameters<typeof pageRows>[0]) =>
  pageRows({ ...ctx, newSettings: true });

describe("membersPageRows", () => {
  it("gives an officer with every grant every row", () => {
    expect(
      membersPageRows({
        permissions: [
          ...CONFIG,
          "members:invite",
          "members:view",
          "members:order",
          "roles:manage",
        ],
      }),
    ).toEqual({
      invited: true,
      joinLink: true,
      defaultRole: true,
      fields: true,
      classes: true,
      nicknames: true,
    });
  });

  it("gives each row only to who can change it", () => {
    expect(membersPageRows({ permissions: ["members:invite"] })).toEqual({
      invited: true,
      joinLink: true,
      defaultRole: false,
      fields: false,
      classes: false,
      nicknames: false,
    });
    // The classes take `members:order` (#6529) and the `members:view` their
    // reads do; `roles:manage` alone no longer opens them.
    expect(membersPageRows({ permissions: ["members:order"] }).classes).toBe(
      false,
    );
    expect(
      membersPageRows({ permissions: ["roles:manage", "members:view"] })
        .classes,
    ).toBe(false);
    expect(
      membersPageRows({ permissions: ["members:order", "members:view"] })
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

describe("useJoinLink", () => {
  it("holds the switch until the links are read again, even after a failure", async () => {
    const { renderHook, act } = await import("@testing-library/react");
    vi.resetModules();
    let release!: () => void;
    const refetch = vi.fn(
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    const revoke = vi.fn(async () => {
      throw new Error("refused");
    });
    vi.doMock("./use-invites", async (actual) => ({
      ...(await actual<typeof import("./use-invites")>()),
      useChapterLinks: () => ({
        data: {
          defaultRole: "member",
          links: [
            {
              id: "l1",
              token: "t",
              role: "member",
              status: "pending",
              expires_at: "2999-01-01T00:00:00Z",
            },
          ],
        },
        refetch,
      }),
      useCreateChapterLink: () => ({ mutateAsync: vi.fn(), isPending: false }),
      useRevokeInvite: () => ({ mutateAsync: revoke, isPending: false }),
    }));
    const { useJoinLink } = await import("./members-settings");
    const { result } = renderHook(() => useJoinLink({ enabled: true }));
    let turned!: Promise<void>;
    await act(async () => {
      turned = result.current.turn(false).catch((error: Error) => {
        throw error;
      });
      turned.catch(() => undefined);
    });
    expect(revoke).toHaveBeenCalledWith("l1");
    // Still held: the links haven't been read again.
    expect(result.current.pending).toBe(true);
    await act(async () => release());
    await expect(turned).rejects.toThrow("refused");
    expect(result.current.pending).toBe(false);
    vi.doUnmock("./use-invites");
  });
});
